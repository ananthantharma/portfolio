package org.ananthan.notes.remember

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import org.ananthan.notes.api.ApiException
import org.ananthan.notes.api.AuthExpiredException
import org.ananthan.notes.api.RememberDto
import org.ananthan.notes.api.RememberFileDto
import org.ananthan.notes.api.RememberRemote
import org.ananthan.notes.data.NotesDb
import org.ananthan.notes.ui.tasks.shrinkPicture
import java.io.File
import java.io.IOException
import java.time.Instant
import java.util.UUID

/**
 * Something parked to sort later: a few words, a picture, or both. Shared with the website's Remember list.
 * [id] is the phone's id (sent as clientId); [serverId] is set once the website has it.
 */
@Entity(tableName = "parked")
data class ParkedItem(
    @PrimaryKey val id: String,
    val text: String,
    /** The picture on the phone: taken here, or a downloaded copy of the website's first picture. */
    val imagePath: String?,
    val createdAt: Long,
    val serverId: String? = null,
    /** The website's files on this item, as JSON (see [remoteFiles]). */
    val files: String = "[]",
    /** Words changed on the phone and not yet sent. */
    val textDirty: Boolean = false,
    /** Deleted on the phone: hidden, and removed for good once the undo window has passed. */
    val deletedAt: Long? = null,
)

private val filesJson = Json { ignoreUnknownKeys = true }
private val fileList = ListSerializer(RememberFileDto.serializer())

fun ParkedItem.remoteFiles(): List<RememberFileDto> = runCatching { filesJson.decodeFromString(fileList, files) }.getOrDefault(emptyList())

@Dao
interface ParkedDao {
    @Query("SELECT * FROM parked WHERE deletedAt IS NULL ORDER BY createdAt DESC") fun all(): Flow<List<ParkedItem>>
    @Query("SELECT COUNT(*) FROM parked WHERE deletedAt IS NULL") fun count(): Flow<Int>
    @Query("SELECT COUNT(*) FROM parked WHERE CASE WHEN serverId IS NULL THEN deletedAt IS NULL ELSE textDirty OR deletedAt IS NOT NULL END") fun unsent(): Flow<Int>
    @Query("SELECT * FROM parked") suspend fun everything(): List<ParkedItem>
    @Query("SELECT * FROM parked WHERE id = :id") suspend fun get(id: String): ParkedItem?
    @Query("SELECT imagePath FROM parked WHERE imagePath IS NOT NULL") suspend fun images(): List<String>
    @Insert(onConflict = OnConflictStrategy.REPLACE) suspend fun put(item: ParkedItem)
    @Query("DELETE FROM parked WHERE id = :id") suspend fun delete(id: String)
}

data class RememberSyncResult(val offline: Boolean = false)

/** The Remember list. Pictures are shrunk (1600px JPEG) and kept in [dir]. */
class RememberRepository(
    private val db: NotesDb,
    private val dir: File,
    private val remote: RememberRemote? = null,
    private val now: () -> Long = System::currentTimeMillis,
    private val io: CoroutineDispatcher = Dispatchers.IO,
) {
    private val dao get() = db.parked()
    private val syncing = Mutex()

    fun items(): Flow<List<ParkedItem>> = dao.all()
    fun count(): Flow<Int> = dao.count()
    /** Parked, reworded or deleted here, and the website doesn't know yet. */
    fun pendingCount(): Flow<Int> = dao.unsent()
    suspend fun get(id: String) = dao.get(id)?.takeIf { it.deletedAt == null }

    suspend fun addNote(text: String): ParkedItem? {
        val t = text.trim().takeIf { it.isNotEmpty() } ?: return null
        return ParkedItem(UUID.randomUUID().toString(), t, null, now()).also { dao.put(it) }
    }

    /** A picture (camera, gallery or shared), with optional words. Null if it isn't a picture. */
    suspend fun addPicture(bytes: ByteArray, text: String = ""): ParkedItem? {
        val id = UUID.randomUUID().toString()
        val path = withContext(io) {
            val small = shrinkPicture(bytes, "$id.jpg") ?: return@withContext null
            dir.mkdirs()
            File(dir, "$id.jpg").apply { writeBytes(small.bytes); setLastModified(now()) }.path
        } ?: return null
        return ParkedItem(id, text.trim(), path, now()).also { dao.put(it) }
    }

    suspend fun setText(id: String, text: String) {
        val item = dao.get(id) ?: return
        val t = text.trim()
        if (t != item.text) dao.put(item.copy(text = t, textDirty = true))
    }

    /** Hidden at once; reaches the website once the undo window has passed. */
    suspend fun delete(id: String): ParkedItem? {
        val item = dao.get(id)?.takeIf { it.deletedAt == null } ?: return null
        dao.put(item.copy(deletedAt = now()))
        return item
    }

    suspend fun restore(item: ParkedItem) {
        val row = dao.get(item.id)
        dao.put(row?.copy(deletedAt = null) ?: item.copy(serverId = null, deletedAt = null, textDirty = false))
    }

    /**
     * Sorted into a task (which has its own copy of the picture): gone for good, with no undo. Waits for a sync
     * under way, so an upload in flight is known about and the website's copy goes too.
     */
    suspend fun done(id: String) = syncing.withLock {
        val item = dao.get(id) ?: return@withLock
        if (item.serverId == null) purge(item) else dao.put(item.copy(deletedAt = now() - UNDO_WINDOW_MS - 1))
    }

    private suspend fun purge(item: ParkedItem) {
        dao.delete(item.id)
        item.imagePath?.let { p -> withContext(io) { File(p).delete() } }
    }

    /** Clears local-only deletions past the undo window, and pictures nothing uses any more. */
    suspend fun tidy() {
        val cutoff = now() - UNDO_WINDOW_MS
        dao.everything().filter { it.serverId == null && (it.deletedAt ?: Long.MAX_VALUE) < cutoff }.forEach { purge(it) }
        val used = dao.images().toSet()
        withContext(io) {
            dir.listFiles()?.filter { it.path !in used && it.lastModified() < cutoff }?.forEach { it.delete() }
        }
    }

    /** The item's picture on the phone, downloading the website's first picture once if needed. */
    suspend fun picture(item: ParkedItem): String? {
        item.imagePath?.takeIf { File(it).exists() }?.let { return it }
        val r = remote ?: return null
        val server = item.serverId ?: return null
        val pic = item.remoteFiles().firstOrNull { it.isPicture } ?: return null
        return try {
            val bytes = r.rememberFile(server, pic.id)
            val file = withContext(io) { dir.mkdirs(); File(dir, "w-${pic.id}.img").apply { writeBytes(bytes); setLastModified(now()) } }
            dao.get(item.id)?.let { dao.put(it.copy(imagePath = file.path)) }
            file.path
        } catch (_: IOException) {
            null
        }
    }

    /** A website file, downloaded to [into] to open on the phone. */
    suspend fun download(item: ParkedItem, file: RememberFileDto, into: File): File? {
        val r = remote ?: return null
        val server = item.serverId ?: return null
        return try {
            val bytes = r.rememberFile(server, file.id)
            withContext(io) {
                into.mkdirs()
                File(into, file.id + "-" + file.name.replace(Regex("[^A-Za-z0-9._ -]"), "_")).apply { writeBytes(bytes) }
            }
        } catch (_: IOException) {
            null
        }
    }

    /**
     * Two-way sync with the website: deletions past the undo window, new items, edited words, then the
     * website's list (new and changed items arrive; items deleted there go).
     */
    suspend fun sync(): RememberSyncResult = syncing.withLock {
        val r = remote ?: return RememberSyncResult()
        try {
            val cutoff = now() - UNDO_WINDOW_MS
            for (item in dao.everything()) {
                val gone = item.deletedAt ?: continue
                if (gone >= cutoff) continue
                item.serverId?.let { r.deleteRemember(it) }
                purge(item)
            }
            for (item in dao.everything().filter { it.serverId == null && it.deletedAt == null }) {
                val picture = item.imagePath?.let(::File)?.takeIf { it.exists() }
                val saved = r.park(item.id, item.text, picture)
                linkTo(item.id, saved)
            }
            for (item in dao.everything().filter { it.serverId != null && it.textDirty && it.deletedAt == null }) {
                val sentText = item.text
                val saved = r.editRemember(item.serverId!!, sentText)
                dao.get(item.id)?.let { now -> dao.put(now.copy(files = encode(saved.files), textDirty = now.text != sentText)) }
            }
            pull(r.rememberList())
            RememberSyncResult()
        } catch (_: AuthExpiredException) {
            RememberSyncResult()
        } catch (_: ApiException) {
            RememberSyncResult()
        } catch (_: IOException) {
            RememberSyncResult(offline = true)
        }
    }

    private suspend fun linkTo(localId: String, saved: RememberDto) {
        val now = dao.get(localId) ?: return
        dao.put(now.copy(serverId = saved.id, files = encode(saved.files), textDirty = now.text != saved.text))
    }

    private suspend fun pull(list: List<RememberDto>) {
        val local = dao.everything()
        val byServer = local.filter { it.serverId != null }.associateBy { it.serverId }
        val byId = local.associateBy { it.id }
        val onServer = list.map { it.id }.toSet()
        for (d in list) {
            val mine = byServer[d.id] ?: d.clientId?.let { byId[it] }?.takeIf { it.serverId == null }
            when {
                mine == null -> dao.put(ParkedItem(d.clientId ?: d.id, d.text, null, created(d), serverId = d.id, files = encode(d.files)))
                mine.deletedAt != null -> if (mine.serverId == null) dao.put(mine.copy(serverId = d.id))
                else -> dao.put(mine.copy(serverId = d.id, files = encode(d.files), text = if (mine.textDirty) mine.text else d.text,
                    imagePath = mine.imagePath.takeIf { p -> mine.id == d.clientId || d.files.any { p != null && p.endsWith("w-${it.id}.img") } }))
            }
        }
        // Deleted on the website (words changed on the phone since are kept: they go back up as new)
        for (item in local) {
            val sid = item.serverId ?: continue
            if (sid in onServer || item.deletedAt != null) continue
            if (item.textDirty) dao.put(item.copy(serverId = null, files = "[]")) else purge(item)
        }
    }

    private fun created(d: RememberDto) = runCatching { Instant.parse(d.createdAt).toEpochMilli() }.getOrElse { now() }
    private fun encode(files: List<RememberFileDto>) = filesJson.encodeToString(fileList, files)

    companion object { const val UNDO_WINDOW_MS = 8_000L }
}
