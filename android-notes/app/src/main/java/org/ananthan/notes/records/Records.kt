package org.ananthan.notes.records

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonPrimitive
import org.ananthan.notes.api.ApiException
import org.ananthan.notes.api.AuthExpiredException
import org.ananthan.notes.data.NotesDb
import java.io.IOException
import java.util.UUID

/** Website lists the phone mirrors. Their names are stored, so don't rename. */
enum class RecordKind(val key: String) { Contact("contact"), Bookmark("bookmark") }

/**
 * One contact or bookmark, kept as the website's own fields ([data], a JSON object) so nothing the phone
 * doesn't show is lost. [id] is the phone's id (sent as clientId) or, for records made on the website, its id.
 */
@Entity(tableName = "records", indices = [Index("kind")])
data class RecordEntity(
    @PrimaryKey val id: String,
    val kind: String,
    val serverId: String?,
    val data: String,
    /** Fields changed on the phone and not yet sent (JSON array of names). */
    val dirty: String = "[]",
    /** Deleted on the phone: hidden, and removed for good once the undo window has passed. */
    val deletedAt: Long? = null,
    val updatedAt: Long,
)

@Dao
interface RecordDao {
    @Query("SELECT * FROM records WHERE kind = :kind AND deletedAt IS NULL") fun live(kind: String): Flow<List<RecordEntity>>
    @Query("SELECT * FROM records WHERE kind = :kind") suspend fun all(kind: String): List<RecordEntity>
    @Query("SELECT * FROM records WHERE id = :id") suspend fun get(id: String): RecordEntity?
    @Query("SELECT COUNT(*) FROM records WHERE CASE WHEN serverId IS NULL THEN deletedAt IS NULL ELSE dirty <> '[]' OR deletedAt IS NOT NULL END") fun unsent(): Flow<Int>
    @Insert(onConflict = OnConflictStrategy.REPLACE) suspend fun put(r: RecordEntity)
    @Query("DELETE FROM records WHERE id = :id") suspend fun delete(id: String)
}

/** A record as screens see it. [synced]: the website has it and every phone change. */
data class Rec(val id: String, val serverId: String?, val fields: JsonObject, val synced: Boolean)

/** The website's side of one list. */
interface RecordRemote {
    suspend fun list(): List<JsonObject>
    /** Returns the website's id. The same [clientId] again returns the first record's id. */
    suspend fun create(clientId: String, fields: JsonObject): String
    /** Sends only [fields]; a JsonNull clears that field. */
    suspend fun update(serverId: String, fields: JsonObject)
    /** Succeeds when it is already gone. */
    suspend fun delete(serverId: String)
}

data class RecordsSyncResult(val offline: Boolean = false)

private val json = Json { ignoreUnknownKeys = true }
private val names = ListSerializer(String.serializer())

class RecordsRepository(private val db: NotesDb, private val now: () -> Long = System::currentTimeMillis) {
    private val dao get() = db.records()
    private val locks = RecordKind.entries.associateWith { Mutex() }

    fun observe(kind: RecordKind): Flow<List<Rec>> = dao.live(kind.key).map { l -> l.map { it.toRec() } }
    suspend fun get(id: String): Rec? = dao.get(id)?.takeIf { it.deletedAt == null }?.toRec()
    /** Made, changed or deleted here, and the website doesn't know yet. */
    fun pendingCount(): Flow<Int> = dao.unsent()

    suspend fun create(kind: RecordKind, fields: JsonObject): String {
        val id = UUID.randomUUID().toString()
        dao.put(RecordEntity(id, kind.key, null, fields.encode(), updatedAt = now()))
        return id
    }

    /** Changes some fields (JsonNull clears one); only those are sent to the website. */
    suspend fun update(id: String, changes: JsonObject) {
        val r = dao.get(id) ?: return
        val fields = JsonObject(r.fields() + changes)
        dao.put(r.copy(data = fields.encode(), dirty = (r.dirtySet() + changes.keys).encodeNames(), updatedAt = now()))
    }

    suspend fun delete(id: String) {
        val r = dao.get(id)?.takeIf { it.deletedAt == null } ?: return
        dao.put(r.copy(deletedAt = now()))
    }

    suspend fun restore(id: String) {
        val r = dao.get(id) ?: return
        dao.put(r.copy(deletedAt = null))
    }

    /**
     * Two-way sync for one list: deletions past the undo window, records made on the phone, changed
     * fields, then the website's list (new and changed records arrive; ones deleted there go).
     */
    suspend fun sync(kind: RecordKind, remote: RecordRemote): RecordsSyncResult = locks.getValue(kind).withLock {
        try {
            val cutoff = now() - UNDO_WINDOW_MS
            for (r in dao.all(kind.key)) {
                val gone = r.deletedAt ?: continue
                if (gone >= cutoff) continue
                r.serverId?.let { remote.delete(it) }
                dao.delete(r.id)
            }
            for (r in dao.all(kind.key).filter { it.serverId == null && it.deletedAt == null }) {
                val sent = r.data
                val serverId = remote.create(r.id, r.fields().withoutNulls())
                dao.get(r.id)?.let { cur -> dao.put(cur.copy(serverId = serverId, dirty = if (cur.data == sent) "[]" else cur.dirty)) }
            }
            for (r in dao.all(kind.key).filter { it.serverId != null && it.deletedAt == null && it.dirtySet().isNotEmpty() }) {
                val keys = r.dirtySet()
                val f = r.fields()
                try {
                    remote.update(r.serverId!!, JsonObject(keys.associateWith { f[it] ?: JsonNull }))
                } catch (e: ApiException) {
                    if (e.code != 404) throw e
                    continue // deleted on the website: the pull below decides
                }
                dao.get(r.id)?.let { cur -> dao.put(cur.copy(dirty = (cur.dirtySet() - keys.filter { k -> cur.fields()[k] == f[k] }.toSet()).encodeNames())) }
            }
            pull(kind, remote.list())
            RecordsSyncResult()
        } catch (_: AuthExpiredException) {
            RecordsSyncResult()
        } catch (_: ApiException) {
            RecordsSyncResult()
        } catch (_: IOException) {
            RecordsSyncResult(offline = true)
        }
    }

    private suspend fun pull(kind: RecordKind, list: List<JsonObject>) {
        val local = dao.all(kind.key)
        val byServer = local.filter { it.serverId != null }.associateBy { it.serverId }
        val byId = local.associateBy { it.id }
        val onServer = HashSet<String>()
        for (doc in list) {
            val sid = doc.str("_id") ?: continue
            onServer += sid
            val cid = doc.str("clientId")
            val mine = byServer[sid] ?: cid?.let { byId[it] }?.takeIf { it.serverId == null }
            when {
                mine == null -> dao.put(RecordEntity(cid?.takeIf { byId[it] == null } ?: "${kind.key}:$sid", kind.key, sid, doc.encode(), updatedAt = now()))
                mine.deletedAt != null -> if (mine.serverId == null) dao.put(mine.copy(serverId = sid))
                else -> {
                    val dirty = mine.dirtySet()
                    val mineFields = mine.fields()
                    val merged = JsonObject(doc + dirty.associateWith { mineFields[it] ?: JsonNull })
                    dao.put(mine.copy(serverId = sid, data = merged.encode()))
                }
            }
        }
        // Deleted on the website: gone here too, unless changed on the phone since (then it goes back up)
        for (r in local) {
            val sid = r.serverId ?: continue
            if (sid in onServer || r.deletedAt != null) continue
            if (r.dirtySet().isNotEmpty()) dao.put(r.copy(serverId = null)) else dao.delete(r.id)
        }
    }

    private fun RecordEntity.toRec() = Rec(id, serverId, fields(), serverId != null && dirtySet().isEmpty())
    private fun RecordEntity.fields(): JsonObject = runCatching { json.parseToJsonElement(data) as JsonObject }.getOrDefault(JsonObject(emptyMap()))
    private fun RecordEntity.dirtySet(): Set<String> = runCatching { json.decodeFromString(names, dirty).toSet() }.getOrDefault(emptySet())
    private fun Set<String>.encodeNames() = json.encodeToString(names, toList())
    private fun JsonObject.encode() = json.encodeToString(JsonObject.serializer(), this)
    private fun JsonObject.withoutNulls() = JsonObject(filterValues { it !is JsonNull })

    companion object { const val UNDO_WINDOW_MS = 8_000L }
}

/** A text field of a website record ("" and missing are both null). */
fun JsonObject.str(key: String): String? = (this[key] as? JsonPrimitive)?.takeIf { it !is JsonNull }?.content?.takeIf { it.isNotEmpty() }
fun JsonObject.bool(key: String): Boolean = (this[key] as? JsonPrimitive)?.content == "true"
