package org.ananthan.notes.files

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.ananthan.notes.api.ApiException
import org.ananthan.notes.api.AuthExpiredException
import org.ananthan.notes.api.DriveFolder
import org.ananthan.notes.api.DriveNotConnectedException
import org.ananthan.notes.api.FilesRemote
import org.ananthan.notes.api.PageFileDto
import org.ananthan.notes.data.NotesDb
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.io.RandomAccessFile
import java.util.UUID

data class FileSyncReport(val sent: Int = 0, val failed: Int = 0, val offline: Boolean = false, val authExpired: Boolean = false)

/**
 * Files on tasks and pages. A chosen file is copied into the app and queued; sync sends it to
 * Google Drive in pieces (as the website does) and puts it on its task or page. Works offline, and
 * for tasks and pages made on the phone that the website hasn't got yet.
 */
class FilesRepository(
    private val db: NotesDb,
    private val remote: FilesRemote,
    private val dir: File,
    private val now: () -> Long = System::currentTimeMillis,
    private val pieceSize: Int = 2 * 1024 * 1024,
    val maxBytes: Long = 100L * 1024 * 1024,
    private val io: kotlinx.coroutines.CoroutineDispatcher = Dispatchers.IO,
) {
    private val dao get() = db.files()
    private val running = Mutex()

    /** Gemini (through the website) proposes one task from pasted text and/or a picture. */
    suspend fun capture(text: String, image: ByteArray?, mime: String?): org.ananthan.notes.api.DraftTask =
        remote.captureTask(text.trim().take(20_000).ifBlank { null }, image?.let { java.util.Base64.getEncoder().encodeToString(it) }, mime)

    fun pending(target: FileTarget, id: String): Flow<List<PendingUpload>> = dao.forTarget(target.kind, id)
    fun allPending(): Flow<List<PendingUpload>> = dao.allFlow()

    /** Copies the file into the app and queues it. Throws [FileTooBigException] (nothing kept) when it's over [maxBytes]. */
    suspend fun queue(target: FileTarget, targetId: String, name: String, mime: String, source: InputStream): PendingUpload = withContext(io) {
        dir.mkdirs()
        val id = UUID.randomUUID().toString()
        val copy = File(dir, id)
        var size = 0L
        try {
            source.use { input ->
                copy.outputStream().use { out ->
                    val buf = ByteArray(64 * 1024)
                    while (true) {
                        val n = input.read(buf); if (n < 0) break
                        size += n
                        if (size > maxBytes) throw FileTooBigException(maxBytes)
                        out.write(buf, 0, n)
                    }
                }
            }
        } catch (e: Exception) {
            copy.delete(); throw e
        }
        val p = PendingUpload(id, target.kind, targetId, copy.absolutePath, cleanName(name), mime.ifBlank { "application/octet-stream" }, size, now())
        dao.add(p)
        p
    }

    suspend fun cancel(id: String) {
        dao.get(id)?.let { File(it.path).delete() }
        dao.delete(id)
    }

    suspend fun retry(id: String) = dao.mark(id, false, null)

    /** Sends every waiting file whose task or page is on the website. Stops at the first sign of being offline or signed out. */
    suspend fun syncAll(): FileSyncReport = running.withLock {
        var r = FileSyncReport()
        for (p in dao.all()) {
            if (p.failed) continue
            val target = websiteId(p) ?: continue
            try {
                send(p, target)
                r = r.copy(sent = r.sent + 1)
            } catch (_: AuthExpiredException) {
                return@withLock r.copy(authExpired = true)
            } catch (e: DriveNotConnectedException) {
                dao.mark(p.id, true, "Google Drive isn't connected. Sign out, sign in with Google again, then retry.")
                r = r.copy(failed = r.failed + 1)
            } catch (e: ApiException) {
                if (e.code >= 500) return@withLock r.copy(offline = true)
                dao.mark(p.id, true, if (e.code == 404) "Its ${if (p.kind == "task") "task" else "page"} is no longer on the website." else e.message)
                r = r.copy(failed = r.failed + 1)
            } catch (_: IOException) {
                return@withLock r.copy(offline = true)
            }
        }
        r
    }

    /** The website's id for the file's task or page, or null while it is still only on the phone. */
    private suspend fun websiteId(p: PendingUpload): String? = when (p.kind) {
        "task" -> p.targetId.takeUnless { it.startsWith("local-") }
        else -> (db.outbox().alias(p.targetId) ?: p.targetId).takeUnless { it.startsWith("local-") }
    }

    private suspend fun send(p: PendingUpload, target: String) {
        val file = File(p.path)
        if (!file.isFile) { dao.delete(p.id); return }
        val folder = if (p.kind == "task") DriveFolder.Tasks else DriveFolder.Pages
        val url = remote.startDriveUpload(p.name, p.mime, p.size, folder)
        var offset = 0L
        var done: org.ananthan.notes.api.DriveFile? = null
        withContext(io) { RandomAccessFile(file, "r") }.use { raf ->
            while (done == null) {
                val n = minOf(pieceSize.toLong(), p.size - offset).toInt()
                val buf = ByteArray(n)
                withContext(io) { raf.seek(offset); raf.readFully(buf) }
                done = remote.sendDrivePiece(url, buf, offset, p.size)
                offset += n
                if (done == null && offset >= p.size) throw ApiException(500, "The upload did not finish")
            }
        }
        val uploaded = done!!
        if (p.kind == "task") {
            val saved = remote.attachToTask(target, uploaded, p.size)
            val old = db.tasks().get(target)
            if (old != null) db.tasks().upsert(listOf(old.copy(files = saved.attachments.map(TaskFile::from))))
        } else {
            remote.attachToPage(target, uploaded, p.size)
        }
        dao.delete(p.id)
        file.delete()
    }

    suspend fun removeTaskFile(taskId: String, fileId: String) {
        val saved = remote.removeTaskFile(taskId, fileId)
        db.tasks().get(taskId)?.let { db.tasks().upsert(listOf(it.copy(files = saved.attachments.map(TaskFile::from)))) }
    }

    suspend fun pageFiles(pageId: String): List<PageFileDto> = remote.pageFiles(db.outbox().alias(pageId) ?: pageId)
    suspend fun removePageFile(id: String) = remote.removePageFile(id)

    private fun cleanName(name: String) = name.replace(Regex("[\\\\/:*?\"<>|\\p{Cntrl}]"), "_").trim().ifEmpty { "file" }.take(200)
}
