package org.ananthan.notes.data

import kotlinx.coroutines.CompletableDeferred
import org.ananthan.notes.api.ApiException
import org.ananthan.notes.api.AuthExpiredException
import org.ananthan.notes.api.DraftTask
import org.ananthan.notes.api.DriveFile
import org.ananthan.notes.api.DriveFolder
import org.ananthan.notes.api.DriveNotConnectedException
import org.ananthan.notes.api.FilesRemote
import org.ananthan.notes.api.PageFileDto
import org.ananthan.notes.api.TaskDto
import org.ananthan.notes.api.TaskFileDto
import java.io.ByteArrayOutputStream
import java.io.IOException

/** In-memory website files and Drive for tests. Shares tasks with [FakeTasks]. */
class FakeFiles(private val tasks: FakeTasks) : FilesRemote {
    var offline = false
    var signedOut = false
    var driveOff = false
    /** Set it to keep an upload waiting until it completes. */
    var holdPiece: CompletableDeferred<Unit>? = null
    var captureReply = DraftTask("Captured")
    var captureFails: Exception? = null
    val captures = mutableListOf<Triple<String?, String?, String?>>()
    val pieces = mutableListOf<Pair<Long, Int>>()
    val starts = mutableListOf<Pair<String, DriveFolder>>()
    val drive = linkedMapOf<String, ByteArray>()
    val pageFiles = linkedMapOf<String, MutableList<PageFileDto>>()
    private val open = mutableMapOf<String, Pair<String, ByteArrayOutputStream>>()
    private var n = 1

    private fun gate() {
        if (offline) throw IOException("offline")
        if (signedOut) throw AuthExpiredException()
    }

    override suspend fun captureTask(text: String?, imageBase64: String?, mimeType: String?): DraftTask {
        gate(); captures += Triple(text, imageBase64, mimeType); captureFails?.let { throw it }; return captureReply
    }

    override suspend fun startDriveUpload(name: String, type: String, size: Long, folder: DriveFolder): String {
        gate(); if (driveOff) throw DriveNotConnectedException()
        starts += name to folder
        val url = "https://www.googleapis.com/upload/drive/v3/files?upload_id=${n++}"
        open[url] = name to ByteArrayOutputStream(); return url
    }

    override suspend fun sendDrivePiece(uploadUrl: String, bytes: ByteArray, from: Long, total: Long): DriveFile? {
        gate()
        holdPiece?.await()
        val (name, out) = open[uploadUrl]!!
        pieces += from to bytes.size
        out.write(bytes)
        if (out.size() < total) return null
        val id = "F${n++}"
        drive[id] = out.toByteArray()
        return DriveFile(id, name, "application/pdf", "https://drive.google.com/file/d/$id/view")
    }

    override suspend fun attachToTask(taskId: String, file: DriveFile, size: Long): TaskDto {
        gate()
        val t = tasks.tasks[taskId] ?: throw ApiException(404, "Task not found")
        val saved = t.copy(attachments = t.attachments + TaskFileDto("A${n++}", file.name, file.mimeType ?: "", size, file.id, file.webViewLink, "drive"))
        tasks.tasks[taskId] = saved; return saved
    }

    override suspend fun removeTaskFile(taskId: String, fileId: String): TaskDto {
        gate()
        val t = tasks.tasks[taskId]!!
        return t.copy(attachments = t.attachments.filter { it._id != fileId }).also { tasks.tasks[taskId] = it }
    }

    override suspend fun pageFiles(pageId: String): List<PageFileDto> { gate(); return pageFiles[pageId].orEmpty().toList() }

    override suspend fun attachToPage(pageId: String, file: DriveFile, size: Long): PageFileDto {
        gate()
        val f = PageFileDto("N${n++}", file.name, file.mimeType ?: "", size, "drive", file.id, file.webViewLink)
        pageFiles.getOrPut(pageId) { mutableListOf() }.add(0, f); return f
    }

    override suspend fun removePageFile(id: String) { gate(); pageFiles.values.forEach { l -> l.removeAll { it._id == id } } }
}
