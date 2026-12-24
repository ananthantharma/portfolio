package org.ananthan.notes.ui.records

import android.content.ClipboardManager
import android.content.Context
import android.graphics.BitmapFactory
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.ContentPaste
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import org.ananthan.notes.api.ApiException
import org.ananthan.notes.ui.tasks.CapturedImage
import org.ananthan.notes.ui.tasks.readPicture

/** Why reading a contact failed, in words for the sheet. */
fun contactReadError(e: Throwable): String = when {
    e is ApiException && e.code == 403 -> "Gemini isn't turned on for your account on the website."
    e is ApiException && e.code == 422 -> e.message ?: "Couldn’t find contact details in that."
    e is ApiException -> "Gemini couldn't read that just now. Try again."
    else -> "You're offline — Gemini needs the internet."
}

/**
 * Paste an email signature, a profile or a message, and/or add a screenshot (or a business card photo):
 * Gemini reads the contact, then the new-contact form opens filled in, to check and save.
 * [onRead] sends them to the website's Gemini; it throws when nothing was found.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ContactCaptureSheet(onRead: suspend (String?, CapturedImage?) -> JsonObject, onFound: (JsonObject) -> Unit, onDismiss: () -> Unit,
                        initialImage: CapturedImage? = null) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var text by rememberSaveable { mutableStateOf("") }
    var image by remember { mutableStateOf(initialImage) }
    var reading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) scope.launch { image = readPicture(ctx, uri) ?: image.also { error = "That picture couldn't be opened." } }
    }
    fun paste() {
        val clip = (ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).primaryClip ?: return
        val item = clip.takeIf { it.itemCount > 0 }?.getItemAt(0) ?: return
        val uri = item.uri
        if (uri != null && (clip.description.hasMimeType("image/*") || ctx.contentResolver.getType(uri)?.startsWith("image/") == true)) {
            scope.launch { image = readPicture(ctx, uri) ?: image }
        } else item.coerceToText(ctx)?.toString()?.takeIf { it.isNotBlank() }?.let { text = if (text.isBlank()) it else text + "\n" + it }
    }
    ModalBottomSheet(onDismissRequest = { if (!reading) onDismiss() }, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = MaterialTheme.colorScheme.background) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).imePadding().navigationBarsPadding().padding(bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Outlined.AutoAwesome, null, tint = MaterialTheme.colorScheme.primary)
                Text("  Add with Gemini", style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
                IconButton(onClick = onDismiss, enabled = !reading) { Icon(Icons.Outlined.Close, "Close") }
            }
            Text("Paste a signature, a LinkedIn profile or a message, or add a screenshot. You'll check the details before saving.",
                style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            OutlinedTextField(text, { text = it; error = null }, Modifier.fillMaxWidth().heightIn(min = 130.dp), minLines = 5,
                placeholder = { Text("e.g. Priya Shah\nDirector, Strategic Sourcing\nAcme Corp · +1 416 555 0101", color = MaterialTheme.colorScheme.outline.copy(alpha = 0.7f)) }, enabled = !reading)
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedButton(onClick = { paste() }, enabled = !reading) { Icon(Icons.Outlined.ContentPaste, null); Text("  Paste") }
                OutlinedButton(onClick = { pick.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }, enabled = !reading) {
                    Icon(Icons.Outlined.Image, null); Text(if (image == null) "  Screenshot" else "  Change picture")
                }
            }
            image?.let { img ->
                val bmp = remember(img) { BitmapFactory.decodeByteArray(img.bytes, 0, img.bytes.size)?.asImageBitmap() }
                Box {
                    if (bmp != null) Image(bmp, "Screenshot to read", Modifier.fillMaxWidth().height(180.dp).clip(RoundedCornerShape(14.dp)), contentScale = ContentScale.Crop)
                    FilledTonalIconButton(onClick = { image = null }, enabled = !reading, modifier = Modifier.align(Alignment.TopEnd).padding(6.dp).size(34.dp)) {
                        Icon(Icons.Outlined.Close, "Remove picture")
                    }
                }
            }
            error?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.error) }
            Button(onClick = {
                reading = true; error = null
                scope.launch {
                    runCatching { onRead(text.takeIf { it.isNotBlank() }, image) }
                        .onSuccess { onFound(it) }
                        .onFailure { error = contactReadError(it) }
                    reading = false
                }
            }, enabled = !reading && (text.isNotBlank() || image != null), shape = RoundedCornerShape(50), modifier = Modifier.fillMaxWidth().height(50.dp)) {
                if (reading) { CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp, color = MaterialTheme.colorScheme.onPrimary); Text("  Reading…") }
                else { Icon(Icons.Outlined.AutoAwesome, null); Text("  Read with Gemini") }
            }
        }
    }
}
