package org.ananthan.notes.ui.invoices

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.CloudUpload
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.OpenInNew
import androidx.compose.material.icons.outlined.ReceiptLong
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenu
import androidx.compose.material3.ExposedDropdownMenuAnchorType
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberModalBottomSheetState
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
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.ananthan.notes.invoices.INVOICE_CATEGORIES
import org.ananthan.notes.invoices.INVOICE_STATUSES
import org.ananthan.notes.invoices.InvoiceDto
import org.ananthan.notes.invoices.InvoiceFields
import org.ananthan.notes.invoices.fields
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

/** Adding: the picture, Gemini reading it, the upload to Google Drive, and the fields to check before saving. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AddInvoiceSheet(d: InvoiceDraft, a: InvoicesActions) {
    ModalBottomSheet(onDismissRequest = a.onCloseDraft, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) { AddInvoiceContent(d, a) }
}

@Composable
fun AddInvoiceContent(d: InvoiceDraft, a: InvoicesActions) {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).navigationBarsPadding().padding(bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("Add invoice", style = MaterialTheme.typography.titleLarge)
            if (d.picture != null) Row(verticalAlignment = Alignment.CenterVertically) {
                Picture(d.picture, Modifier.size(72.dp))
                Column(Modifier.padding(start = 12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    if (d.reading) Line(Icons.Outlined.AutoAwesome, "Gemini is reading it…", MaterialTheme.colorScheme.primary, busy = true)
                    else if (d.readError == null) Line(Icons.Outlined.AutoAwesome, "Read by Gemini. Check the details.", MaterialTheme.colorScheme.onSurfaceVariant)
                    when (val u = d.upload) {
                        is Upload.Sending -> Line(Icons.Outlined.CloudUpload, "Saving to Google Drive… ${(u.fraction * 100).toInt()}%", MaterialTheme.colorScheme.onSurfaceVariant)
                        is Upload.Done -> Line(Icons.Outlined.CheckCircle, "Saved to Google Drive", Paid)
                        is Upload.Failed -> Line(Icons.Outlined.ErrorOutline, "Not in Google Drive yet", MaterialTheme.colorScheme.error)
                        Upload.None -> {}
                    }
                }
            }
            if (d.reading) LinearProgressIndicator(Modifier.fillMaxWidth())
            d.readError?.let { Text("$it You can fill it in yourself.", color = Due, style = MaterialTheme.typography.bodySmall) }
            InvoiceForm(d.fields, a.onEditDraft, enabled = !d.saving)
            (d.upload as? Upload.Failed)?.let { f ->
                Text(f.message, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = a.onRetryUpload, enabled = !d.saving) { Text("Try Drive again") }
                    TextButton(onClick = { a.onSaveDraft(true) }, enabled = !d.saving && !d.reading) { Text("Save without the picture") }
                }
            }
            d.error?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
            Button(onClick = { a.onSaveDraft(false) }, enabled = !d.saving && !d.reading && d.upload !is Upload.Failed, modifier = Modifier.fillMaxWidth()) {
                if (d.saving) { CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp); Spacer(Modifier.width(8.dp)) }
                Text(if (d.saving && d.upload is Upload.Sending) "Finishing the upload…" else "Save invoice")
            }
        }
}

/** One invoice: its picture (loaded now), its fields to change, delete, and a link to the picture in Google Drive. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun InvoiceDetailSheet(inv: InvoiceDto, a: InvoicesActions, onDismiss: () -> Unit) {
    var fields by remember(inv.id, inv.updatedAt) { mutableStateOf(inv.fields()) }
    var confirmDelete by remember { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }
    val picture by produceState<ByteArray?>(null, inv.id) { if (inv.hasPicture) value = a.picture(inv.id) }
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).navigationBarsPadding().padding(bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(inv.vendorName ?: "Invoice", style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
                IconButton(onClick = { confirmDelete = true }) { Icon(Icons.Outlined.Delete, "Delete invoice", tint = MaterialTheme.colorScheme.error) }
            }
            when {
                picture != null -> Picture(picture!!, Modifier.fillMaxWidth().heightIn(max = 360.dp), fit = true)
                inv.hasPicture -> Box(Modifier.fillMaxWidth().heightIn(min = 120.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
            }
            inv.drive?.webViewLink?.let { link ->
                TextButton(onClick = { a.onOpenLink(link) }) { Icon(Icons.Outlined.OpenInNew, null, Modifier.size(16.dp)); Spacer(Modifier.width(6.dp)); Text("Open in Google Drive") }
            }
            InvoiceForm(fields, { fields = it }, enabled = !saving)
            Button(onClick = { saving = true; a.onSave(inv.id, fields) { ok -> if (ok) onDismiss() else saving = false } }, enabled = !saving, modifier = Modifier.fillMaxWidth()) { Text("Save") }
        }
    }
    if (confirmDelete) AlertDialog(
        onDismissRequest = { confirmDelete = false },
        title = { Text("Delete this invoice?") },
        text = { Text(if (inv.drive != null) "Its picture stays in your Google Drive." else "This can’t be undone.") },
        confirmButton = { TextButton(onClick = { confirmDelete = false; a.onDelete(inv.id); onDismiss() }) { Text("Delete", color = MaterialTheme.colorScheme.error) } },
        dismissButton = { TextButton(onClick = { confirmDelete = false }) { Text("Cancel") } },
    )
}

@Composable
private fun Line(icon: androidx.compose.ui.graphics.vector.ImageVector, text: String, color: androidx.compose.ui.graphics.Color, busy: Boolean = false) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        if (busy) CircularProgressIndicator(Modifier.size(14.dp), strokeWidth = 2.dp, color = color) else Icon(icon, null, Modifier.size(16.dp), tint = color)
        Spacer(Modifier.width(6.dp))
        Text(text, style = MaterialTheme.typography.bodySmall, color = color)
    }
}

@Composable
private fun Picture(bytes: ByteArray, modifier: Modifier, fit: Boolean = false) {
    val image by produceState<ImageBitmap?>(null, bytes) { value = withContext(Dispatchers.Default) { InvoicePictures.decode(bytes, 1400)?.asImageBitmap() } }
    Box(modifier.clip(RoundedCornerShape(12.dp)).background(MaterialTheme.colorScheme.surfaceVariant), contentAlignment = Alignment.Center) {
        image?.let { Image(it, "The invoice", contentScale = if (fit) ContentScale.Fit else ContentScale.Crop, modifier = if (fit) Modifier.fillMaxWidth() else Modifier.matchParentSize()) }
            ?: Icon(Icons.Outlined.ReceiptLong, null, tint = MaterialTheme.colorScheme.outline)
    }
}

/** The invoice's fields, shared by adding and editing. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun InvoiceForm(f: InvoiceFields, onChange: (InvoiceFields) -> Unit, enabled: Boolean = true) {
    var more by rememberSaveable { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        OutlinedTextField(f.vendorName, { onChange(f.copy(vendorName = it)) }, Modifier.fillMaxWidth(), enabled = enabled, singleLine = true, label = { Text("Vendor") })
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            val decimal = KeyboardOptions(keyboardType = KeyboardType.Decimal)
            OutlinedTextField(f.amount, { onChange(f.copy(amount = it)) }, Modifier.weight(1f), enabled = enabled, singleLine = true, label = { Text("Amount") }, keyboardOptions = decimal)
            OutlinedTextField(f.tax, { onChange(f.copy(tax = it)) }, Modifier.weight(1f), enabled = enabled, singleLine = true, label = { Text("Tax") }, keyboardOptions = decimal)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            DateField("Invoice date", f.date, { onChange(f.copy(date = it)) }, enabled, Modifier.weight(1f))
            DateField("Due date", f.dueDate, { onChange(f.copy(dueDate = it)) }, enabled, Modifier.weight(1f))
        }
        CategoryField(f.category, { onChange(f.copy(category = it)) }, enabled)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            INVOICE_STATUSES.forEach { s -> FilterChip(f.status == s, onClick = { onChange(f.copy(status = s)) }, enabled = enabled, label = { Text(s) }) }
        }
        OutlinedTextField(f.description, { onChange(f.copy(description = it)) }, Modifier.fillMaxWidth(), enabled = enabled, singleLine = true, label = { Text("What it’s for") })
        Text(if (more) "Fewer details" else "More details", color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.labelLarge,
            fontWeight = FontWeight.SemiBold, modifier = Modifier.clickable { more = !more }.padding(vertical = 4.dp))
        if (more) {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(f.currency, { onChange(f.copy(currency = it.uppercase().take(3))) }, Modifier.weight(1f), enabled = enabled, singleLine = true, label = { Text("Currency") })
                OutlinedTextField(f.gstNumber, { onChange(f.copy(gstNumber = it)) }, Modifier.weight(2f), enabled = enabled, singleLine = true, label = { Text("GST/HST number") })
            }
            OutlinedTextField(f.vendorAddress, { onChange(f.copy(vendorAddress = it)) }, Modifier.fillMaxWidth(), enabled = enabled, label = { Text("Vendor address") }, minLines = 2)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DateField(label: String, value: String, onChange: (String) -> Unit, enabled: Boolean, modifier: Modifier) {
    var picking by remember { mutableStateOf(false) }
    Box(modifier) {
        OutlinedTextField(value.takeIf { it.isNotBlank() }?.let(::shortDay).orEmpty(), {}, Modifier.fillMaxWidth(), readOnly = true, enabled = enabled, singleLine = true,
            label = { Text(label) }, trailingIcon = { Icon(Icons.Outlined.CalendarMonth, null) })
        Box(Modifier.matchParentSize().clickable(enabled = enabled) { picking = true })
    }
    if (picking) {
        val initial = runCatching { LocalDate.parse(value).atStartOfDay().toInstant(ZoneOffset.UTC).toEpochMilli() }.getOrNull()
        val state = rememberDatePickerState(initialSelectedDateMillis = initial)
        DatePickerDialog(
            onDismissRequest = { picking = false },
            confirmButton = {
                TextButton(onClick = {
                    state.selectedDateMillis?.let { onChange(Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate().toString()) }
                    picking = false
                }) { Text("OK") }
            },
            dismissButton = { TextButton(onClick = { onChange(""); picking = false }) { Text("Clear") } },
        ) { DatePicker(state) }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun CategoryField(value: String, onChange: (String) -> Unit, enabled: Boolean) {
    var open by remember { mutableStateOf(false) }
    val options = if (value.isNotBlank() && value !in INVOICE_CATEGORIES) listOf(value) + INVOICE_CATEGORIES else INVOICE_CATEGORIES
    ExposedDropdownMenuBox(open, { if (enabled) open = it }) {
        OutlinedTextField(value.ifBlank { "None" }, {}, Modifier.fillMaxWidth().menuAnchor(ExposedDropdownMenuAnchorType.PrimaryNotEditable), readOnly = true,
            enabled = enabled, singleLine = true, label = { Text("Category") }, trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(open) })
        ExposedDropdownMenu(open, { open = false }) {
            DropdownMenuItem(text = { Text("None") }, onClick = { onChange(""); open = false })
            options.forEach { c -> DropdownMenuItem(text = { Text(c) }, onClick = { onChange(c); open = false }) }
        }
    }
}
