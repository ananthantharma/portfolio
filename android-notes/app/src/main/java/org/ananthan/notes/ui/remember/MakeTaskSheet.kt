package org.ananthan.notes.ui.remember

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material3.Checkbox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import org.ananthan.notes.api.DraftTask
import org.ananthan.notes.ui.tasks.Review
import org.ananthan.notes.ui.tasks.ReviewList
import org.ananthan.notes.remember.remoteFiles

/** Swipe right on a parked item: Gemini reads it into a task to check, then it leaves Remember once saved. */
@OptIn(ExperimentalMaterial3Api::class)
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
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = MaterialTheme.colorScheme.background) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 22.dp).navigationBarsPadding().padding(bottom = 16.dp)) {
            if (review != null) {
                ReviewList(review, onEditDraft, onRemoveDraft, onSave, onDismiss, source = "what you parked") {
                    if (review.image != null && review.drafts.size == 1) {
                        Row(Modifier.fillMaxWidth().padding(top = 10.dp).clip(RoundedCornerShape(12.dp)).clickable { onAttachImage(!review.attachImage) },
                            verticalAlignment = Alignment.CenterVertically) {
                            Checkbox(review.attachImage, onAttachImage)
                            Text("Keep the picture on the task", style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                }
            } else {
                Column(Modifier.fillMaxWidth().padding(vertical = 24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Icon(Icons.Outlined.AutoAwesome, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(32.dp))
                    Spacer(Modifier.height(10.dp))
                    Text(if (thinking) "Making a task…" else "Getting it ready…", style = MaterialTheme.typography.headlineSmall)
                    Spacer(Modifier.height(18.dp))
                    LinearProgressIndicator(Modifier.fillMaxWidth().clip(RoundedCornerShape(50)))
                }
            }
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
