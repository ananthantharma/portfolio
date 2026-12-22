package org.ananthan.notes.files

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.Query
import kotlinx.coroutines.flow.Flow
import kotlinx.serialization.Serializable
import org.ananthan.notes.api.TaskFileDto
import java.io.IOException

enum class FileTarget(val kind: String) { Task("task"), Page("page") }

class FileTooBigException(val limit: Long) : IOException("File is over ${sizeLabel(limit)}")

/** "820 KB", "3.4 MB". */
fun sizeLabel(bytes: Long): String = when {
    bytes < 1024 -> "$bytes B"
    bytes < 1024 * 1024 -> "${bytes / 1024} KB"
    bytes < 10L * 1024 * 1024 -> String.format(java.util.Locale.US, "%.1f MB", bytes / 1048576.0)
    else -> "${bytes / (1024 * 1024)} MB"
}

/** A file on a task, as kept on the phone. [driveId] set for Google Drive files. */
@Serializable
data class TaskFile(val id: String, val name: String, val type: String = "", val size: Long = 0, val driveId: String? = null, val link: String? = null) {
    companion object {
        fun from(d: TaskFileDto) = TaskFile(d._id.ifEmpty { "file-" + (d.fileId ?: d.name) }, d.name, d.type, d.size, d.fileId?.takeIf { d.storageType == "drive" || d.storageType == null && d.webViewLink != null }, d.webViewLink)
    }
}

/**
 * A file chosen on the phone, waiting to go to Google Drive and onto its task or page.
 * The bytes are a private copy at [path] until it is sent. [targetId] may be a phone-only id until that is sent.
 */
@Entity(tableName = "pending_uploads", primaryKeys = ["id"])
data class PendingUpload(
    val id: String,
    val kind: String,
    val targetId: String,
    val path: String,
    val name: String,
    val mime: String,
    val size: Long,
    val addedAt: Long,
    val failed: Boolean = false,
    val error: String? = null,
)

@Dao
interface FileDao {
    @Insert suspend fun add(p: PendingUpload)
    @Query("SELECT * FROM pending_uploads ORDER BY addedAt") suspend fun all(): List<PendingUpload>
    @Query("SELECT * FROM pending_uploads ORDER BY addedAt") fun allFlow(): Flow<List<PendingUpload>>
    @Query("SELECT * FROM pending_uploads WHERE kind = :kind AND targetId = :targetId ORDER BY addedAt") fun forTarget(kind: String, targetId: String): Flow<List<PendingUpload>>
    @Query("SELECT * FROM pending_uploads WHERE id = :id") suspend fun get(id: String): PendingUpload?
    @Query("DELETE FROM pending_uploads WHERE id = :id") suspend fun delete(id: String)
    @Query("UPDATE pending_uploads SET failed = :failed, error = :error WHERE id = :id") suspend fun mark(id: String, failed: Boolean, error: String?)
    @Query("UPDATE pending_uploads SET targetId = :to WHERE kind = :kind AND targetId = :from") suspend fun retarget(kind: String, from: String, to: String)
}
