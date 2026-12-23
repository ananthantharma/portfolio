package org.ananthan.notes.ui.tasks

import android.content.ClipboardManager
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.clickable
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AddPhotoAlternate
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.ContentPaste
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.ananthan.notes.api.DraftTask
import java.io.ByteArrayOutputStream

/** Longest side of a picture sent to Gemini: enough to read a screenshot, small enough to send quickly. */
const val CAPTURE_MAX_SIDE = 1600

/** How much to shrink a [w]×[h] picture so its longest side is at most [max] (1 = keep). */
fun captureScale(w: Int, h: Int, max: Int = CAPTURE_MAX_SIDE): Float = if (w <= 0 || h <= 0) 1f else minOf(1f, max.toFloat() / maxOf(w, h))

/** Reads a picture and shrinks it to a JPEG for Gemini (and for keeping on the task). Null if it can't be read. */
fun shrinkPicture(bytes: ByteArray, name: String = "Screenshot.jpg"): CapturedImage? {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
    if (bounds.outWidth <= 0) return null
    var sample = 1
    while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= CAPTURE_MAX_SIDE) sample *= 2
    val decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample }) ?: return null
    val s = captureScale(decoded.width, decoded.height)
    val bmp = if (s < 1f) Bitmap.createScaledBitmap(decoded, (decoded.width * s).toInt(), (decoded.height * s).toInt(), true) else decoded
    val out = ByteArrayOutputStream()
    bmp.compress(Bitmap.CompressFormat.JPEG, 85, out)
    return CapturedImage(out.toByteArray(), "image/jpeg", name.substringBeforeLast('.').ifBlank { "Screenshot" } + ".jpg")
}

suspend fun readPicture(ctx: Context, uri: Uri): CapturedImage? = withContext(Dispatchers.IO) {
    runCatching {
        val bytes = ctx.contentResolver.openInputStream(uri)?.use { it.readBytes() } ?: return@runCatching null
        shrinkPicture(bytes, org.ananthan.notes.ui.files.pickedFrom(ctx, uri).name)
    }.getOrNull()
}

/**
 * Paste an email, a message or rough notes, and/or add a screenshot: Gemini turns it into one task
 * to review. [initialText] / [initialImage] come from something shared into the app.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CaptureSheet(
    thinking: Boolean,
    review: Review?,
    initialText: String = "",
    initialImage: CapturedImage? = null,
    onCapture: (String, CapturedImage?) -> Unit,
    onAttachImage: (Boolean) -> Unit,
    onEditDraft: (Int, DraftTask) -> Unit,
    onRemoveDraft: (Int) -> Unit,
    onSave: () -> Unit,
    onDismiss: () -> Unit,
) {
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = MaterialTheme.colorScheme.background) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 22.dp).navigationBarsPadding().padding(bottom = 16.dp)) {
            CaptureBody(thinking, review, initialText, initialImage, onCapture, onAttachImage, onEditDraft, onRemoveDraft, onSave, onDismiss)
        }
    }
}

/** What the capture sheet shows: input, then "reading", then the task to review. */
@Composable
internal fun androidx.compose.foundation.layout.ColumnScope.CaptureBody(
    thinking: Boolean,
    review: Review?,
    initialText: String,
    initialImage: CapturedImage?,
    onCapture: (String, CapturedImage?) -> Unit,
    onAttachImage: (Boolean) -> Unit,
    onEditDraft: (Int, DraftTask) -> Unit,
    onRemoveDraft: (Int) -> Unit,
    onSave: () -> Unit,
    onDismiss: () -> Unit,
) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var text by rememberSaveable { mutableStateOf(initialText) }
    var image by remember { mutableStateOf(initialImage) }
    var unreadable by remember { mutableStateOf(false) }
    val pickPhoto = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) scope.launch { val img = readPicture(ctx, uri); unreadable = img == null; if (img != null) image = img }
    }
    when {
        review != null -> ReviewList(review, onEditDraft, onRemoveDraft, onSave, onDismiss,
            source = if (review.image != null && review.heard.isBlank()) "your screenshot" else "what you pasted") {
            if (review.image != null && review.drafts.size == 1) {
                Row(Modifier.fillMaxWidth().padding(top = 10.dp).clip(RoundedCornerShape(12.dp)).clickable { onAttachImage(!review.attachImage) },
                    verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(review.attachImage, onAttachImage)
                    Text("Keep the screenshot on the task", style = MaterialTheme.typography.bodyMedium)
                }
            }
        }
        thinking -> Column(Modifier.fillMaxWidth().padding(vertical = 24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Icon(Icons.Outlined.AutoAwesome, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(32.dp))
            Spacer(Modifier.height(10.dp))
            Text("Reading it…", style = MaterialTheme.typography.headlineSmall)
            Text("Gemini is working out the task, who owes what, and any dates.", style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 6.dp))
            Spacer(Modifier.height(18.dp))
            LinearProgressIndicator(Modifier.fillMaxWidth().clip(RoundedCornerShape(50)))
        }
        else -> {
            Text("Make a task", style = MaterialTheme.typography.headlineSmall)
            Text("Paste an email, a chat or rough notes, or add a screenshot. Gemini writes the task, checklist and due date for you to check.",
                style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 4.dp, bottom = 14.dp))
            OutlinedTextField(text, { text = it }, Modifier.fillMaxWidth().heightIn(min = 140.dp, max = 260.dp),
                placeholder = { Text("Paste or type here") }, shape = RoundedCornerShape(14.dp))
            Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                OutlinedButton(onClick = {
                    val clip = (ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).primaryClip
                    val pasted = clip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(ctx)?.toString().orEmpty()
                    if (pasted.isNotBlank()) text = if (text.isBlank()) pasted else text + "\n\n" + pasted
                }) { Icon(Icons.Outlined.ContentPaste, null, Modifier.size(18.dp)); Spacer(Modifier.width(6.dp)); Text("Paste") }
                OutlinedButton(onClick = { pickPhoto.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }) {
                    Icon(Icons.Outlined.AddPhotoAlternate, null, Modifier.size(18.dp)); Spacer(Modifier.width(6.dp)); Text(if (image == null) "Screenshot" else "Change")
                }
            }
            if (unreadable) Text("Couldn't open that picture.", color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 6.dp))
            image?.let { img ->
                val bmp = remember(img) { BitmapFactory.decodeByteArray(img.bytes, 0, img.bytes.size)?.asImageBitmap() }
                if (bmp != null) Box(Modifier.padding(top = 12.dp)) {
                    Image(bmp, "Screenshot", Modifier.height(150.dp).clip(RoundedCornerShape(12.dp)), contentScale = ContentScale.Fit)
                    Surface(onClick = { image = null }, shape = CircleShape, color = MaterialTheme.colorScheme.surface.copy(alpha = 0.9f),
                        modifier = Modifier.align(Alignment.TopEnd).padding(6.dp).size(28.dp)) {
                        Box(contentAlignment = Alignment.Center) { Icon(Icons.Outlined.Close, "Remove screenshot", Modifier.size(16.dp)) }
                    }
                }
            }
            Spacer(Modifier.height(18.dp))
            Button(onClick = { onCapture(text, image) }, enabled = text.isNotBlank() || image != null, shape = RoundedCornerShape(50),
                modifier = Modifier.fillMaxWidth().height(50.dp)) {
                Icon(Icons.Outlined.AutoAwesome, null, Modifier.size(18.dp)); Spacer(Modifier.width(8.dp)); Text("Make the task")
            }
        }
    }
}

