package org.ananthan.notes.ui.files

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.CloudUpload
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material.icons.outlined.InsertDriveFile
import androidx.compose.material.icons.outlined.PictureAsPdf
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.TableChart
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import org.ananthan.notes.BuildConfig
import org.ananthan.notes.api.PageFileDto
import org.ananthan.notes.files.PendingUpload
import org.ananthan.notes.files.TaskFile
import org.ananthan.notes.files.sizeLabel
import java.io.InputStream

/** A file chosen on the phone: its name, type and a way to read it. */
class PickedFile(val name: String, val mime: String, val open: () -> InputStream)

/** A file already on a task or page, ready to show. [url] opens it (Google Drive, or the website). */
data class FileItem(val id: String, val name: String, val type: String, val size: Long, val url: String?)

fun TaskFile.toItem(taskId: String) = FileItem(id, name, type, size,
    link ?: "${BuildConfig.BASE_URL}/api/todos/$taskId/attachments?attachmentId=$id&inline=1")

fun PageFileDto.toItem() = FileItem(_id, filename, contentType, size,
    webViewLink ?: "${BuildConfig.BASE_URL}/api/attachments/$_id")

/** Opens the system file picker (any type, several at once). */
@Composable
fun rememberFilePicker(onPicked: (List<PickedFile>) -> Unit): () -> Unit {
    val ctx = LocalContext.current
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
        onPicked(uris.map { pickedFrom(ctx, it) })
    }
    return { launcher.launch(arrayOf("*/*")) }
}

fun pickedFrom(ctx: Context, uri: Uri): PickedFile {
    val cr = ctx.contentResolver
    val name = runCatching {
        cr.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c -> if (c.moveToFirst()) c.getString(0) else null }
    }.getOrNull() ?: uri.lastPathSegment?.substringAfterLast('/') ?: "file"
    val mime = cr.getType(uri) ?: "application/octet-stream"
    return PickedFile(name, mime) { cr.openInputStream(uri) ?: throw java.io.IOException("Can't read $name") }
}

/** Drive links go to the Drive app (or browser); files kept on the website open in a browser tab. */
fun openFile(ctx: Context, url: String) {
    val uri = url.toUri()
    if (uri.host?.endsWith("google.com") == true) {
        try { ctx.startActivity(Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); return } catch (_: ActivityNotFoundException) {}
    }
    runCatching { CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(ctx, uri) }
}

fun fileIcon(type: String, name: String): ImageVector {
    val ext = name.substringAfterLast('.', "").lowercase()
    return when {
        type.startsWith("image/") || ext in setOf("png", "jpg", "jpeg", "gif", "webp", "heic") -> Icons.Outlined.Image
        type == "application/pdf" || ext == "pdf" -> Icons.Outlined.PictureAsPdf
        ext in setOf("xls", "xlsx", "csv") || type.contains("spreadsheet") -> Icons.Outlined.TableChart
        ext in setOf("doc", "docx", "txt", "rtf", "md") || type.contains("word") || type.startsWith("text/") -> Icons.Outlined.Description
        else -> Icons.Outlined.InsertDriveFile
    }
}

/** Files on a task or page plus those still waiting to upload. */
@Composable
fun FilesList(
    items: List<FileItem>,
    uploads: List<PendingUpload>,
    onRemove: (FileItem) -> Unit,
    onCancel: (String) -> Unit,
    onRetry: (String) -> Unit,
) {
    val ctx = LocalContext.current
    var confirm by remember { mutableStateOf<FileItem?>(null) }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        uploads.forEach { u ->
            FileRow(fileIcon(u.mime, u.name), u.name,
                if (u.failed) (u.error ?: "Couldn't upload") else "${sizeLabel(u.size)} · Waiting to upload",
                error = u.failed, onClick = null) {
                if (u.failed) IconButton(onClick = { onRetry(u.id) }) { Icon(Icons.Outlined.Refresh, "Try again") }
                IconButton(onClick = { onCancel(u.id) }) { Icon(Icons.Outlined.Close, "Don't upload") }
            }
        }
        items.forEach { f ->
            FileRow(fileIcon(f.type, f.name), f.name, listOfNotNull(sizeLabel(f.size).takeIf { f.size > 0 }, "Google Drive".takeIf { f.url?.contains("google.com") == true }).joinToString(" · "),
                onClick = f.url?.let { { openFile(ctx, it) } }) {
                IconButton(onClick = { confirm = f }) { Icon(Icons.Outlined.DeleteOutline, "Remove ${f.name}") }
            }
        }
    }
    confirm?.let { f ->
        AlertDialog(onDismissRequest = { confirm = null },
            title = { Text("Remove “${f.name}”?") },
            text = { Text(if (f.url?.contains("google.com") == true) "It comes off here and goes to your Google Drive trash, where you can restore it." else "It comes off here.") },
            confirmButton = { TextButton(onClick = { onRemove(f); confirm = null }) { Text("Remove") } },
            dismissButton = { TextButton(onClick = { confirm = null }) { Text("Keep") } })
    }
}

@Composable
private fun FileRow(icon: ImageVector, name: String, detail: String, error: Boolean = false, onClick: (() -> Unit)?, actions: @Composable () -> Unit) {
    Surface(shape = RoundedCornerShape(14.dp), color = MaterialTheme.colorScheme.surfaceContainerLow, modifier = Modifier.fillMaxWidth()) {
        Row(Modifier.then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier).padding(start = 12.dp, top = 6.dp, bottom = 6.dp),
            verticalAlignment = Alignment.CenterVertically) {
            Box(contentAlignment = Alignment.Center) {
                Icon(icon, null, Modifier.size(22.dp), tint = MaterialTheme.colorScheme.primary)
                if (onClick == null && !error) Icon(Icons.Outlined.CloudUpload, null, Modifier.size(11.dp).align(Alignment.BottomEnd), tint = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(name, style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.MiddleEllipsis)
                if (detail.isNotEmpty()) Row(verticalAlignment = Alignment.CenterVertically) {
                    if (error) Icon(Icons.Outlined.ErrorOutline, null, Modifier.size(12.dp).padding(end = 2.dp), tint = MaterialTheme.colorScheme.error)
                    Text(detail, style = MaterialTheme.typography.labelSmall, color = if (error) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant, maxLines = if (error) 4 else 1)
                }
            }
            actions()
        }
    }
}

