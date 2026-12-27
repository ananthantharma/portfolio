package org.ananthan.notes.ui.invoices

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material.icons.automirrored.outlined.ReceiptLong
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.CloudUpload
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.ananthan.notes.invoices.INVOICE_CATEGORIES
import org.ananthan.notes.invoices.INVOICE_STATUSES
import org.ananthan.notes.invoices.InvoiceDto
import org.ananthan.notes.invoices.InvoiceFields
import org.ananthan.notes.invoices.fields
import org.ananthan.notes.ui.common.AskFirst
import org.ananthan.notes.ui.common.ChoiceField
import org.ananthan.notes.ui.common.DayField
import org.ananthan.notes.ui.common.LineButton
import org.ananthan.notes.ui.common.MainButton
import org.ananthan.notes.ui.common.Say
import org.ananthan.notes.ui.common.Segments
import org.ananthan.notes.ui.common.Sheet
import org.ananthan.notes.ui.common.WordField
import org.ananthan.notes.ui.common.framed
import org.ananthan.notes.ui.theme.tones

/** Adding: the picture, Gemini reading it, the upload to Google Drive, and the fields to check before saving. */
@Composable
fun AddInvoiceSheet(d: InvoiceDraft, a: InvoicesActions, onHide: () -> Unit) =
    Sheet(onHide, "Add invoice", tools = { if (d.picture != null || d.fields != InvoiceFields()) TextButton(a.onCloseDraft, enabled = !d.saving) { Text("Discard") } }) { AddInvoiceContent(d, a) }

@Composable
fun ColumnScope.AddInvoiceContent(d: InvoiceDraft, a: InvoicesActions) {
    val c = MaterialTheme.colorScheme
    if (d.picture != null) Row(Modifier.padding(bottom = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        Picture(d.picture, Modifier.size(64.dp))
        Column(Modifier.weight(1f).padding(start = 12.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
            if (d.reading) Step(Icons.Outlined.AutoAwesome, "Gemini is reading it…", c.primary, busy = true)
            else if (d.readError == null) Step(Icons.Outlined.AutoAwesome, "Read by Gemini. Check the details.", c.onSurfaceVariant)
            else Step(Icons.Outlined.ErrorOutline, "${d.readError} You can fill it in yourself.", MaterialTheme.tones.due)
            when (val u = d.upload) {
                is Upload.Sending -> Step(Icons.Outlined.CloudUpload, "Saving to Google Drive… ${(u.fraction * 100).toInt()}%", c.onSurfaceVariant, busy = true)
                is Upload.Done -> Step(Icons.Outlined.CheckCircle, "Saved to Google Drive", MaterialTheme.tones.up)
                is Upload.Failed -> Step(Icons.Outlined.ErrorOutline, "Not in Google Drive yet", c.error)
                Upload.None -> {}
            }
        }
    }
    InvoiceForm(d.fields, a.onEditDraft, enabled = !d.saving)
    val failed = d.upload as? Upload.Failed
    failed?.let { Wrong(it.message) }
    d.error?.let { Wrong(it) }
    if (failed != null && !d.saving) Row(Modifier.padding(top = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        LineButton({ a.onSaveDraft(true) }, Modifier.weight(1f), enabled = !d.reading) { Say("Save without it") }
        MainButton(a.onRetryUpload, Modifier.weight(1f)) { Say("Try Drive again") }
    } else MainButton({ a.onSaveDraft(false) }, Modifier.fillMaxWidth().padding(top = 16.dp), enabled = !d.saving && !d.reading) {
        if (d.saving) { CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp, color = c.outline); Spacer(Modifier.width(10.dp)) }
        Say(if (d.saving && d.upload is Upload.Sending) "Finishing the upload…" else "Save invoice")
    }
}

/**
 * One invoice: its picture (loaded now), its fields to change, delete, and a link to the picture in Google Drive.
 * [kept] is what was changed and not saved; the screen holds it, so a sheet swiped away loses nothing.
 */
@Composable
fun InvoiceDetailSheet(inv: InvoiceDto, kept: InvoiceFields?, onKeep: (InvoiceFields?) -> Unit, a: InvoicesActions, onDismiss: () -> Unit) {
    var asking by remember { mutableStateOf(false) }
    Sheet(onDismiss, inv.vendorName ?: "Invoice", tools = {
        if (kept != null) TextButton({ onKeep(null) }) { Text("Undo changes") }
        IconButton({ asking = true }, Modifier.size(44.dp)) { Icon(Icons.Outlined.DeleteOutline, "Delete this invoice", Modifier.size(21.dp), tint = MaterialTheme.colorScheme.error) }
    }) { InvoiceDetailBody(inv, kept, onKeep, a, onDismiss) }
    if (asking) AskFirst("Delete this invoice?", if (inv.drive != null) "Its picture stays in your Google Drive." else "This can’t be undone.", "Delete",
        onYes = { asking = false; onKeep(null); a.onDelete(inv.id); onDismiss() }, onNo = { asking = false })
}

@Composable
internal fun ColumnScope.InvoiceDetailBody(inv: InvoiceDto, kept: InvoiceFields?, onKeep: (InvoiceFields?) -> Unit, a: InvoicesActions, onDone: () -> Unit) {
    val stored = remember(inv) { inv.fields() }
    val fields = kept ?: stored
    var saving by remember { mutableStateOf(false) }
    var missing by remember(inv.id) { mutableStateOf(false) }
    val picture by produceState<ByteArray?>(null, inv.id) { if (inv.hasPicture) { value = a.picture(inv.id); missing = value == null } }
    val shown = picture
    when {
        shown != null -> Picture(shown, Modifier.fillMaxWidth().heightIn(max = 340.dp), fit = true)
        inv.hasPicture && !missing -> Box(Modifier.fillMaxWidth().height(140.dp).clip(RoundedCornerShape(12.dp)).background(MaterialTheme.colorScheme.surfaceVariant), contentAlignment = Alignment.Center) { CircularProgressIndicator(Modifier.size(24.dp), strokeWidth = 2.dp) }
        inv.hasPicture -> Text("The picture couldn't be loaded just now.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
    inv.drive?.webViewLink?.let { link -> LineButton({ a.onOpenLink(link) }, Modifier.fillMaxWidth().padding(top = 10.dp)) { Say("Open in Google Drive", Icons.AutoMirrored.Outlined.OpenInNew) } }
    Spacer(Modifier.height(12.dp))
    InvoiceForm(fields, { onKeep(it.takeIf { it != stored }) }, enabled = !saving)
    MainButton({ saving = true; a.onSave(inv.id, fields) { ok -> if (ok) { onKeep(null); onDone() } else saving = false } }, Modifier.fillMaxWidth().padding(top = 16.dp), enabled = !saving && kept != null) {
        Say(if (saving) "Saving…" else "Save changes")
    }
}

@Composable
private fun Step(icon: ImageVector, text: String, ink: Color, busy: Boolean = false) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        if (busy) CircularProgressIndicator(Modifier.size(15.dp), strokeWidth = 2.dp, color = ink) else Icon(icon, null, Modifier.size(17.dp), tint = ink)
        Text(text, style = MaterialTheme.typography.labelLarge, color = ink, modifier = Modifier.padding(start = 8.dp))
    }
}

@Composable
private fun Wrong(text: String) = Text(text, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(top = 10.dp).semantics { liveRegion = LiveRegionMode.Polite })

@Composable
private fun Picture(bytes: ByteArray, modifier: Modifier, fit: Boolean = false) {
    val image by produceState<ImageBitmap?>(null, bytes) { value = withContext(Dispatchers.Default) { InvoicePictures.decode(bytes, 1400)?.asImageBitmap() } }
    val c = MaterialTheme.colorScheme
    Box(modifier.framed(12.dp).background(c.surfaceVariant), contentAlignment = Alignment.Center) {
        image?.let { Image(it, "The invoice", contentScale = if (fit) ContentScale.Fit else ContentScale.Crop, modifier = if (fit) Modifier.fillMaxWidth() else Modifier.matchParentSize()) }
            ?: Icon(Icons.AutoMirrored.Outlined.ReceiptLong, null, tint = c.outline)
    }
}

/** The invoice's fields, shared by adding and editing. */
@Composable
fun InvoiceForm(f: InvoiceFields, onChange: (InvoiceFields) -> Unit, enabled: Boolean = true) {
    var more by rememberSaveable { mutableStateOf(false) }
    val turn by animateFloatAsState(if (more) 180f else 0f, label = "more")
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        WordField("Vendor", f.vendorName, { onChange(f.copy(vendorName = it)) }, enabled = enabled, capital = KeyboardCapitalization.Words)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            WordField(if (f.currency == "CAD") "Amount" else "Amount (${f.currency})", f.amount, { onChange(f.copy(amount = it)) }, Modifier.weight(1f), enabled = enabled, keyboard = KeyboardType.Decimal)
            WordField("Tax", f.tax, { onChange(f.copy(tax = it)) }, Modifier.weight(1f), enabled = enabled, keyboard = KeyboardType.Decimal)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            DayField("Date", f.date, { onChange(f.copy(date = it)) }, Modifier.weight(1f), none = "Not set", enabled = enabled)
            DayField("Due", f.dueDate, { onChange(f.copy(dueDate = it)) }, Modifier.weight(1f), none = "Not set", enabled = enabled)
        }
        ChoiceField("Category", f.category, if (f.category.isNotBlank() && f.category !in INVOICE_CATEGORIES) listOf(f.category) + INVOICE_CATEGORIES else INVOICE_CATEGORIES, { onChange(f.copy(category = it)) }, none = "None", enabled = enabled)
        Segments(INVOICE_STATUSES, f.status, { if (enabled) onChange(f.copy(status = it)) }, Modifier.fillMaxWidth()) { it }
        WordField("What it’s for", f.description, { onChange(f.copy(description = it)) }, enabled = enabled, capital = KeyboardCapitalization.Sentences)
        Row(Modifier.clip(RoundedCornerShape(8.dp)).clickable { more = !more }.heightIn(min = 44.dp).padding(end = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("More details", color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.labelLarge)
            Icon(Icons.Outlined.ExpandMore, if (more) "Fold" else "Show", Modifier.padding(start = 4.dp).size(18.dp).rotate(turn), tint = MaterialTheme.colorScheme.primary)
        }
        if (more) {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                WordField("Currency", f.currency, { onChange(f.copy(currency = it.uppercase().take(3))) }, Modifier.weight(1f), enabled = enabled, capital = KeyboardCapitalization.Characters)
                WordField("GST/HST number", f.gstNumber, { onChange(f.copy(gstNumber = it)) }, Modifier.weight(2f), enabled = enabled, capital = KeyboardCapitalization.Characters)
            }
            WordField("Vendor address", f.vendorAddress, { onChange(f.copy(vendorAddress = it)) }, enabled = enabled, capital = KeyboardCapitalization.Words, lines = 2)
        }
    }
}
