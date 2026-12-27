package org.ananthan.notes.ui.remember

import androidx.compose.runtime.Composable
import org.ananthan.notes.api.DraftTask
import org.ananthan.notes.remember.remoteFiles
import org.ananthan.notes.ui.common.Sheet
import org.ananthan.notes.ui.tasks.KeepPicture
import org.ananthan.notes.ui.tasks.Reading
import org.ananthan.notes.ui.tasks.Review
import org.ananthan.notes.ui.tasks.ReviewList

/** Swipe right on a parked item: Gemini reads it into a task to check, then it leaves Remember once saved. */
@Composable
fun MakeTaskSheet(
    thinking: Boolean,
    review: Review?,
    onAttachImage: (Boolean) -> Unit,
    onEditDraft: (Int, DraftTask) -> Unit,
    onRemoveDraft: (Int) -> Unit,
    onSave: () -> Unit,
    onDismiss: () -> Unit,
) {
    Sheet(onDismiss, scrolls = false) {
        if (review == null) Reading(if (thinking) "Making a task…" else "Getting it ready…")
        else ReviewList(review, onEditDraft, onRemoveDraft, onSave, onDismiss, source = "what you parked") {
            if (review.image != null && review.drafts.size == 1) KeepPicture("Keep the picture on the task", review.attachImage, onAttachImage)
        }
    }
}

/** What Gemini reads: the words, or the file names when there are none. */
fun taskText(item: org.ananthan.notes.remember.ParkedItem): String =
    item.text.ifBlank { item.remoteFiles().filter { !it.isPicture }.joinToString("\n") { it.name } }

/** The parked picture, ready to send with the task. */
suspend fun taskPicture(item: org.ananthan.notes.remember.ParkedItem, path: String?): org.ananthan.notes.ui.tasks.CapturedImage? {
    val file = path?.let { java.io.File(it) }?.takeIf { it.exists() } ?: return null
    val mime = if (file.name.endsWith(".jpg")) "image/jpeg"
        else item.remoteFiles().firstOrNull { it.isPicture }?.mime ?: "image/jpeg"
    val bytes = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { file.readBytes() }
    return org.ananthan.notes.ui.tasks.CapturedImage(bytes, mime, if (mime == "image/jpeg") "Photo.jpg" else "Photo")
}

/** The task's title when Gemini can't be reached and there are no words. */
fun fallbackTitle(item: org.ananthan.notes.remember.ParkedItem): String =
    "Photo from " + java.time.Instant.ofEpochMilli(item.createdAt).atZone(java.time.ZoneId.systemDefault()).toLocalDate()
        .format(java.time.format.DateTimeFormatter.ofPattern("d MMM"))

/** Opens a downloaded Remember file in whatever app handles it. */
fun openFile(ctx: android.content.Context, file: java.io.File?, mime: String) {
    if (file == null) {
        android.widget.Toast.makeText(ctx, "Couldn't download it. Check your connection.", android.widget.Toast.LENGTH_SHORT).show(); return
    }
    val uri = androidx.core.content.FileProvider.getUriForFile(ctx, ctx.packageName + ".files", file)
    val view = android.content.Intent(android.content.Intent.ACTION_VIEW).setDataAndType(uri, mime).addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION)
    runCatching { ctx.startActivity(android.content.Intent.createChooser(view, file.name)) }
        .onFailure { android.widget.Toast.makeText(ctx, "No app here opens that file.", android.widget.Toast.LENGTH_SHORT).show() }
}
