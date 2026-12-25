package org.ananthan.notes.api

import kotlinx.serialization.Serializable
import java.io.IOException

/** Google Drive isn't connected for this account on the website (sign in with Google again). */
class DriveNotConnectedException : IOException("Google Drive is not connected")

/** The Drive folders the website keeps files in. */
enum class DriveFolder(val folderName: String) { Tasks("Portfolio Task Attachments"), Pages("Portfolio Page Attachments"), Invoices("Portfolio Invoices") }

/** A file just uploaded to Google Drive. */
@Serializable
data class DriveFile(val id: String, val name: String = "", val mimeType: String? = null, val webViewLink: String? = null)

/** A file on a task. Drive files open in Drive; older ones are stored on the website itself. */
@Serializable
data class TaskFileDto(
    /** Always set by the website; tolerated missing so one odd file can't hide the task list. */
    val _id: String = "",
    val name: String = "File",
    val type: String = "",
    val size: Long = 0,
    val fileId: String? = null,
    val webViewLink: String? = null,
    val storageType: String? = null,
)

/** A file on a notes page. */
@Serializable
data class PageFileDto(
    val _id: String = "",
    val filename: String = "File",
    val contentType: String = "",
    val size: Long = 0,
    val storageType: String? = null,
    val fileId: String? = null,
    val webViewLink: String? = null,
    val createdAt: String? = null,
)

@Serializable internal data class ImagePart(val data: String, val mimeType: String)
/** The website's /api/gemini/generate reply. */
@Serializable internal data class GeminiText(val text: String? = null)

@Serializable internal data class CaptureBody(val text: String? = null, val image: ImagePart? = null)
@Serializable internal data class DriveStartBody(val action: String = "initiate", val name: String, val type: String, val folderName: String, val size: Long)
@Serializable internal data class DriveStartReply(val uploadUrl: String? = null, val error: String? = null)
@Serializable internal data class DrivePieceReply(val status: Int = 0, val file: DriveFile? = null)
@Serializable internal data class TaskFileBody(val fileId: String, val name: String, val type: String, val size: Long, val webViewLink: String?)

/** Files on tasks and pages (kept in the account's Google Drive), and Gemini task capture. */
interface FilesRemote {
    /** Gemini (on the website) turns pasted text and/or a picture (base64) into one proposed task. */
    suspend fun captureTask(text: String?, imageBase64: String?, mimeType: String?): DraftTask
    /** Starts a Drive upload; returns the address the pieces go to. */
    suspend fun startDriveUpload(name: String, type: String, size: Long, folder: DriveFolder): String
    /** Sends one piece (starting at byte [from] of [total]). Returns the file once the last piece is in, else null. */
    suspend fun sendDrivePiece(uploadUrl: String, bytes: ByteArray, from: Long, total: Long): DriveFile?
    suspend fun attachToTask(taskId: String, file: DriveFile, size: Long): TaskDto
    suspend fun removeTaskFile(taskId: String, fileId: String): TaskDto
    suspend fun pageFiles(pageId: String): List<PageFileDto>
    suspend fun attachToPage(pageId: String, file: DriveFile, size: Long): PageFileDto
    suspend fun removePageFile(id: String)
}
