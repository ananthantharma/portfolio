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
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AddPhotoAlternate
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.ContentPaste
import androidx.compose.material3.Checkbox
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import java.io.ByteArrayOutputStream
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.ananthan.notes.api.DraftTask
import org.ananthan.notes.ui.common.Field
import org.ananthan.notes.ui.common.LineButton
import org.ananthan.notes.ui.common.MainButton
import org.ananthan.notes.ui.common.Say
import org.ananthan.notes.ui.common.Sheet
import org.ananthan.notes.ui.common.framed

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

/** What is being handed to Gemini. The screen keeps it, so a sheet swiped away by accident loses nothing. */
class Pasted(text: String = "", image: CapturedImage? = null) {
    var text by mutableStateOf(text)
    var image by mutableStateOf(image)
    val isEmpty get() = text.isBlank() && image == null
    fun clear() { text = ""; image = null }
}

@Composable
fun rememberPasted(): Pasted = rememberSaveable(saver = Saver<Pasted, String>({ it.text }, { Pasted(it) })) { Pasted() }

/** Paste an email, a message or rough notes, and/or add a screenshot: Gemini turns it into one task to review. */
@Composable
fun CaptureSheet(
    thinking: Boolean,
    review: Review?,
    pasted: Pasted,
    onCapture: (String, CapturedImage?) -> Unit,
    onAttachImage: (Boolean) -> Unit,
    onEditDraft: (Int, DraftTask) -> Unit,
    onRemoveDraft: (Int) -> Unit,
    onSave: () -> Unit,
    onDismiss: () -> Unit,
) {
    Sheet(onDismiss, scrolls = false) { CaptureBody(thinking, review, pasted, onCapture, onAttachImage, onEditDraft, onRemoveDraft, onSave, onDismiss) }
}

/** What the capture sheet shows: input, then "reading", then the task to review. */
@Composable
internal fun ColumnScope.CaptureBody(
    thinking: Boolean,
    review: Review?,
    pasted: Pasted,
    onCapture: (String, CapturedImage?) -> Unit,
    onAttachImage: (Boolean) -> Unit,
    onEditDraft: (Int, DraftTask) -> Unit,
    onRemoveDraft: (Int) -> Unit,
    onSave: () -> Unit,
    onDismiss: () -> Unit,
) {
    when {
        review != null -> ReviewList(review, onEditDraft, onRemoveDraft, onSave, onDismiss,
            source = if (review.image != null && review.heard.isBlank()) "your screenshot" else "what you pasted") {
            if (review.image != null && review.drafts.size == 1) KeepPicture("Keep the screenshot on the task", review.attachImage, onAttachImage)
        }
        thinking -> Reading("Reading it…", "Gemini is working out the task, who owes what, and any dates.")
        else -> Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState())) {
            PasteStep("Make a task", "Paste an email, a chat or rough notes, or add a screenshot. Gemini writes the task, checklist and due date for you to check.",
                "Paste or type here", pasted, "Make the task") { onCapture(pasted.text, pasted.image) }
        }
    }
}

/** Words and/or a picture for Gemini to read: paste them, type them, or pick the picture. */
@Composable
internal fun ColumnScope.PasteStep(title: String, help: String, hint: String, pasted: Pasted, go: String, error: String? = null, onGo: () -> Unit) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var unreadable by remember { mutableStateOf(false) }
    val take = { uri: Uri -> scope.launch { val read = readPicture(ctx, uri); unreadable = read == null; if (read != null) pasted.image = read }; Unit }
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri -> if (uri != null) take(uri) }
    SheetIntro(title, help) { if (!pasted.isEmpty) TextButton({ pasted.clear(); unreadable = false }) { Text("Clear") } }
    Field(pasted.text, { pasted.text = it }, Modifier.fillMaxWidth().heightIn(max = 280.dp), placeholder = { Text(hint) }, minLines = 5, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
    pasted.image?.let { img -> PickedPicture(img.bytes, "Picture", onRemove = { pasted.image = null }) }
    (if (unreadable) "That picture couldn't be opened." else error)?.let {
        Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(top = 10.dp).semantics { liveRegion = LiveRegionMode.Polite })
    }
    Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        LineButton({ pastedPicture(ctx)?.let(take) ?: pastedText(ctx)?.let { pasted.text = if (pasted.text.isBlank()) it else pasted.text + "\n\n" + it } }, Modifier.weight(1f)) { Say("Paste", Icons.Outlined.ContentPaste) }
        LineButton({ pick.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }, Modifier.weight(1f)) {
            Say(if (pasted.image == null) "Picture" else "Change", Icons.Outlined.AddPhotoAlternate)
        }
    }
    MainButton(onGo, Modifier.fillMaxWidth().padding(top = 16.dp), enabled = !pasted.isEmpty) { Say(go, Icons.Outlined.AutoAwesome) }
}

/** The picture on the clipboard, or null. */
private fun pastedPicture(ctx: Context): Uri? {
    val clip = (ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).primaryClip
    val uri = clip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.uri ?: return null
    return uri.takeIf { clip.description.hasMimeType("image/*") || ctx.contentResolver.getType(uri)?.startsWith("image/") == true }
}

/** The words on the clipboard, or null. */
fun pastedText(ctx: Context): String? {
    val clip = (ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).primaryClip
    return clip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(ctx)?.toString()?.takeIf { it.isNotBlank() }
}

/** A name and a word of help at the top of a sheet's step. */
@Composable
internal fun SheetIntro(title: String, help: String, tools: @Composable RowScope.() -> Unit = {}) {
    Row(Modifier.fillMaxWidth().heightIn(min = 32.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(title, style = MaterialTheme.typography.headlineSmall, modifier = Modifier.weight(1f).semantics { heading() })
        tools()
    }
    Text(help, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 4.dp, bottom = 14.dp))
}

/** A picture you chose, with a cross to drop it. */
@Composable
internal fun PickedPicture(bytes: ByteArray, label: String, onRemove: (() -> Unit)?, height: Dp = 150.dp) {
    val bmp = remember(bytes) { BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap() } ?: return
    Box(Modifier.padding(top = 12.dp)) {
        Image(bmp, label, Modifier.height(height).framed(12.dp), contentScale = ContentScale.Fit)
        if (onRemove != null) Surface(onRemove, Modifier.align(Alignment.TopEnd).padding(6.dp).size(30.dp), shape = CircleShape, color = MaterialTheme.colorScheme.inverseSurface.copy(alpha = 0.82f), contentColor = MaterialTheme.colorScheme.inverseOnSurface) {
            Box(contentAlignment = Alignment.Center) { Icon(Icons.Outlined.Close, "Remove ${label.lowercase()}", Modifier.size(17.dp)) }
        }
    }
}

/** While Gemini works. */
@Composable
internal fun Reading(title: String, line: String? = null) {
    Column(Modifier.fillMaxWidth().padding(top = 18.dp, bottom = 22.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(48.dp).clip(RoundedCornerShape(15.dp)).background(MaterialTheme.colorScheme.primaryContainer), contentAlignment = Alignment.Center) {
            Icon(Icons.Outlined.AutoAwesome, null, Modifier.size(24.dp), tint = MaterialTheme.colorScheme.onPrimaryContainer)
        }
        Text(title, style = MaterialTheme.typography.headlineSmall, modifier = Modifier.padding(top = 12.dp).semantics { liveRegion = LiveRegionMode.Polite })
        if (line != null) Text(line, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 4.dp))
        LinearProgressIndicator(Modifier.width(160.dp).padding(top = 18.dp).clip(CircleShape), trackColor = MaterialTheme.colorScheme.surfaceContainerHighest)
    }
}

/** Whether the picture a task was read from stays on it. */
@Composable
internal fun KeepPicture(text: String, on: Boolean, onChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().padding(top = 8.dp).clip(RoundedCornerShape(10.dp)).toggleable(on, role = Role.Checkbox, onValueChange = onChange).heightIn(min = 44.dp), verticalAlignment = Alignment.CenterVertically) {
        Checkbox(on, null)
        Text(text, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(start = 10.dp))
    }
}
