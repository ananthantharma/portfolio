package org.ananthan.notes.ui.invoices

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ReceiptLong
import androidx.compose.material.icons.outlined.AddPhotoAlternate
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.EditNote
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material.icons.outlined.SearchOff
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import java.io.File
import java.text.NumberFormat
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Currency
import java.util.Locale
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.ananthan.notes.greetings.next
import org.ananthan.notes.invoices.InvoiceDto
import org.ananthan.notes.invoices.InvoiceFields
import org.ananthan.notes.invoices.InvoiceSummary
import org.ananthan.notes.invoices.fields
import org.ananthan.notes.ui.common.AddButton
import org.ananthan.notes.ui.common.AskFirst
import org.ananthan.notes.ui.common.ButtonShape
import org.ananthan.notes.ui.common.Chip
import org.ananthan.notes.ui.common.ChipLine
import org.ananthan.notes.ui.common.EmptyState
import org.ananthan.notes.ui.common.Frame
import org.ananthan.notes.ui.common.FrameTop
import org.ananthan.notes.ui.common.Line
import org.ananthan.notes.ui.common.ListRow
import org.ananthan.notes.ui.common.RowBones
import org.ananthan.notes.ui.common.SearchField
import org.ananthan.notes.ui.common.SectionLabel
import org.ananthan.notes.ui.common.TopTool
import org.ananthan.notes.ui.common.framed
import org.ananthan.notes.ui.common.rememberDrafts
import org.ananthan.notes.ui.common.shortDay
import org.ananthan.notes.ui.common.smallPicture
import org.ananthan.notes.ui.theme.figures
import org.ananthan.notes.ui.theme.tones

class InvoicesActions(
    val onYear: (String?) -> Unit = {},
    val onQuery: (String) -> Unit = {},
    val onMore: () -> Unit = {},
    val onRefresh: () -> Unit = {},
    val onPicture: (original: ByteArray, mime: String, scan: ByteArray, thumb: ByteArray?) -> Unit = { _, _, _, _ -> },
    val onManual: () -> Unit = {},
    val onEditDraft: (InvoiceFields) -> Unit = {},
    val onSaveDraft: (withoutPicture: Boolean) -> Unit = {},
    val onRetryUpload: () -> Unit = {},
    val onCloseDraft: () -> Unit = {},
    val onSave: (id: String, InvoiceFields, done: (ok: Boolean) -> Unit) -> Unit = { _, _, _ -> },
    val onDelete: (String) -> Unit = {},
    val onMessageShown: () -> Unit = {},
    val thumb: suspend (InvoiceDto) -> ByteArray? = { null },
    val picture: suspend (String) -> ByteArray? = { null },
    val onOpenLink: (String) -> Unit = {},
)

internal fun money(n: Double?, currency: String? = "CAD"): String {
    if (n == null) return "—"
    val f = NumberFormat.getCurrencyInstance(Locale.CANADA)
    runCatching { f.currency = Currency.getInstance(currency?.takeIf { it.length == 3 } ?: "CAD") }
    return f.format(n)
}

private fun monthOf(day: String) = runCatching { LocalDate.parse(day).format(DateTimeFormatter.ofPattern("MMMM yyyy", Locale.getDefault())) }.getOrDefault("No date")

/** Invoices: snap a bill (or pick a picture) and Gemini fills it in; the picture is kept in Google Drive. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun InvoicesScreen(ui: InvoicesUi, a: InvoicesActions, startWith: String? = null, startParked: Boolean = false) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val snackbar = remember { SnackbarHostState() }
    var opened by rememberSaveable { mutableStateOf(startWith) }
    var refreshing by remember { mutableStateOf(false) }
    // An invoice being added, put aside when its sheet is swiped away; and changes to a known one that weren't saved
    var parked by rememberSaveable { mutableStateOf(startParked) }
    val changes = rememberDrafts<InvoiceFields>()
    var instead by remember { mutableStateOf<(() -> Unit)?>(null) }
    LaunchedEffect(ui.draft == null) { if (ui.draft == null) parked = false }

    fun take(bytes: ByteArray, mime: String) = scope.launch {
        val prepared = withContext(Dispatchers.Default) { runCatching { InvoicePictures.prepare(bytes) }.getOrNull() }
        if (prepared == null) snackbar.showSnackbar("Couldn’t open that picture. Try a JPG or PNG.")
        else { parked = false; a.onPicture(bytes, mime, prepared.scanJpeg, prepared.thumbJpeg) }
    }
    var shot by rememberSaveable { mutableStateOf<String?>(null) }
    val camera = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { ok ->
        val file = shot?.let(::File)
        if (ok && file != null) scope.launch {
            withContext(Dispatchers.IO) { runCatching { file.readBytes() }.getOrNull().also { file.delete() } }?.let { take(it, "image/jpeg") }
        }
    }
    val gallery = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri: Uri? ->
        if (uri != null) scope.launch {
            val mime = ctx.contentResolver.getType(uri) ?: "image/jpeg"
            withContext(Dispatchers.IO) { runCatching { ctx.contentResolver.openInputStream(uri)?.use { it.readBytes() } }.getOrNull() }?.let { take(it, mime) }
        }
    }
    fun takePhoto() {
        val dir = File(ctx.cacheDir, "camera").apply { mkdirs() }
        val file = File(dir, "invoice-${System.currentTimeMillis()}.jpg")
        shot = file.path
        runCatching { camera.launch(FileProvider.getUriForFile(ctx, ctx.packageName + ".files", file)) }
    }
    /** Starts another invoice; asks first when one is still waiting, and never while one is on its way. */
    fun start(how: () -> Unit) {
        if (ui.draft?.saving == true) scope.launch { snackbar.showSnackbar("Still saving the last one. Try again in a moment.") }
        else if (ui.draft != null && parked) instead = how else how()
    }

    LaunchedEffect(ui.message) { ui.message?.let { snackbar.showSnackbar(it); a.onMessageShown() } }
    val list = rememberLazyListState()
    LaunchedEffect(list, ui.next) {
        snapshotFlow { list.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0 }.collect { last ->
            if (ui.next != null && last >= list.layoutInfo.totalItemsCount - 6) a.onMore()
        }
    }

    val searching = ui.query.isNotBlank()
    Frame(
        top = {
            FrameTop("Invoices", line = AnnotatedString(if (ui.loading && ui.items.isEmpty()) "Bills and receipts" else if (searching) "${ui.total} found" else "${ui.total} ${if (ui.total == 1) "invoice" else "invoices"}" + (ui.year?.let { " in $it" } ?: ""))) {
                TopTool(Icons.Outlined.EditNote, "Type one in", { start { parked = false; a.onManual() } })
                TopTool(Icons.Outlined.AddPhotoAlternate, "Choose a picture of an invoice", { start { gallery.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) } })
            }
        },
        floating = { AddButton(Icons.Outlined.PhotoCamera, "Take a photo of an invoice", { start(::takePhoto) }) },
        snackbar = snackbar,
    ) { bottom ->
        Column(Modifier.fillMaxSize()) {
            SearchField(ui.query, a.onQuery, "Search invoices", Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp))
            ChipLine(Modifier.padding(vertical = 8.dp)) {
                Chip(ui.year == null, { a.onYear(null) }, "All time")
                ui.summary?.years.orEmpty().forEach { y -> Chip(ui.year == y.year, { a.onYear(y.year) }, y.year, count = y.count) }
            }
            PullToRefreshBox(refreshing, onRefresh = { refreshing = true; a.onRefresh(); scope.launch { delay(900); refreshing = false } }, modifier = Modifier.weight(1f)) {
                LazyColumn(Modifier.fillMaxSize(), state = list, contentPadding = PaddingValues(bottom = bottom + 84.dp)) {
                    ui.draft?.takeIf { parked }?.let { d -> item(key = "parked") { Waiting(d, onOpen = { parked = false }, onDrop = a.onCloseDraft, Modifier.animateItem()) } }
                    if (!searching && ui.summary != null && ui.summary.total.count > 0) item(key = "summary") { Summary(ui.summary, ui.year) }
                    when {
                        ui.error != null && ui.items.isEmpty() -> item(key = "error") { EmptyState(Icons.Outlined.CloudOff, "Couldn't load your invoices", ui.error) }
                        ui.loading && ui.items.isEmpty() -> item(key = "loading") { RowBones(7) }
                        ui.items.isEmpty() && searching -> item(key = "none") { EmptyState(Icons.Outlined.SearchOff, "Nothing found", "No invoice matches “${ui.query.trim()}”.") }
                        ui.items.isEmpty() -> item(key = "empty") { EmptyState(Icons.AutoMirrored.Outlined.ReceiptLong, "No invoices yet", "Take a photo of a bill with the camera button. Gemini fills in the details, and the picture is kept in your Google Drive.") }
                        else -> {
                            var last = ""
                            ui.items.forEach { inv ->
                                val month = monthOf(inv.day)
                                if (month != last) item(key = "m-$month-${inv.id}") { SectionLabel(month) }
                                last = month
                                item(key = inv.id) { InvoiceRow(inv, a, changed = changes[inv.id] != null, Modifier.animateItem()) { opened = inv.id } }
                            }
                            if (ui.next != null) item(key = "more") {
                                Box(Modifier.fillMaxWidth().padding(top = 6.dp), contentAlignment = Alignment.Center) {
                                    TextButton(a.onMore, enabled = !ui.loadingMore) { Text(if (ui.loadingMore) "Loading…" else "Show more (${ui.total - ui.items.size} left)") }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    ui.draft?.takeIf { !parked }?.let { d ->
        val empty = d.picture == null && d.fields == InvoiceFields()
        AddInvoiceSheet(d, a) { if (empty) a.onCloseDraft() else parked = true }
    }
    ui.items.firstOrNull { it.id == opened }?.let { inv ->
        InvoiceDetailSheet(inv, changes[inv.id], { changes[inv.id] = it }, a) { opened = null }
    }
    instead?.let { go ->
        AskFirst("Start another invoice?", "${ui.draft?.fields?.vendorName?.ifBlank { null }?.let { "The one from $it" } ?: "The one you began"} isn't saved yet. Starting another throws it away.", "Start another", "Go back to it",
            onYes = { instead = null; go() }, onNo = { instead = null; parked = false })
    }
}

/** An invoice you began and put aside. */
@Composable
private fun Waiting(d: InvoiceDraft, onOpen: () -> Unit, onDrop: () -> Unit, modifier: Modifier) {
    val c = MaterialTheme.colorScheme
    Row(modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp).clip(ButtonShape).background(MaterialTheme.tones.dueSoft).clickable(onClick = onOpen).padding(start = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        if (d.saving) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp, color = MaterialTheme.tones.due) else Icon(Icons.Outlined.EditNote, null, Modifier.size(20.dp), tint = MaterialTheme.tones.due)
        val from = d.fields.vendorName.ifBlank { null }
        Text(when {
            d.saving -> "Saving ${from ?: "the invoice"}…"
            d.error != null -> "${from ?: "The invoice"} couldn't be saved. Tap to see why."
            else -> "${from ?: "An invoice"} isn't saved yet. Tap to finish it."
        }, style = MaterialTheme.typography.labelLarge, color = c.onSurface, modifier = Modifier.weight(1f).heightIn(min = 44.dp).wrapContentHeight().padding(start = 10.dp, top = 6.dp, bottom = 6.dp))
        if (!d.saving) IconButton(onDrop, Modifier.size(44.dp)) { Icon(Icons.Outlined.Close, "Throw it away", Modifier.size(18.dp), tint = c.onSurfaceVariant) }
    }
}

/** What was spent, how much of it was tax, what is still open, and where most of it went. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Summary(s: InvoiceSummary, year: String?) {
    val c = MaterialTheme.colorScheme
    Column(Modifier.padding(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 10.dp)) {
        Text("Spent ${year?.let { "in $it" } ?: "so far"}", style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(money(s.total.amount), style = MaterialTheme.typography.headlineLarge.figures, modifier = Modifier.alignByBaseline())
            Text("${money(s.total.tax)} of it tax", style = MaterialTheme.typography.bodySmall.figures, color = c.onSurfaceVariant, modifier = Modifier.alignByBaseline())
        }
        FlowRow(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            listOf("Overdue", "Pending", "Paid").forEach { st -> s.statuses[st]?.takeIf { it > 0 }?.let { StatusTag("$it ${st.lowercase()}", st) } }
        }
        val top = s.categories.take(3)
        val most = top.maxOfOrNull { it.amount }?.takeIf { it > 0 } ?: 1.0
        if (top.isNotEmpty()) Column(Modifier.padding(top = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            top.forEach { cat ->
                Column(Modifier.semantics(mergeDescendants = true) {}) {
                    Row {
                        Text(cat.category, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f).padding(end = 12.dp))
                        Text(money(cat.amount), style = MaterialTheme.typography.bodySmall.figures, color = c.onSurfaceVariant)
                    }
                    Box(Modifier.fillMaxWidth().padding(top = 3.dp).height(5.dp).clip(CircleShape).background(c.surfaceVariant)) {
                        Box(Modifier.fillMaxWidth((cat.amount / most).toFloat().coerceIn(0.03f, 1f)).fillMaxHeight().clip(CircleShape).background(c.primary))
                    }
                }
            }
        }
    }
    Line()
}

/** Paid, pending or overdue, in its colour and in words. */
@Composable
internal fun StatusTag(text: String, status: String) {
    val t = MaterialTheme.tones
    val c = MaterialTheme.colorScheme
    val (ink, behind) = when (status) { "Paid" -> t.up to t.upSoft; "Overdue" -> c.error to c.errorContainer; else -> t.due to t.dueSoft }
    Text(text, color = ink, style = MaterialTheme.typography.labelSmall, maxLines = 1, modifier = Modifier.clip(RoundedCornerShape(6.dp)).background(behind).padding(horizontal = 7.dp, vertical = 2.dp))
}

@Composable
private fun InvoiceRow(inv: InvoiceDto, a: InvoicesActions, changed: Boolean, modifier: Modifier, onOpen: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val thumb = smallPicture(if (inv.hasThumb) "invoice ${inv.id} ${inv.updatedAt}" else null) {
        a.thumb(inv)?.let { b -> withContext(Dispatchers.Default) { InvoicePictures.decode(b, 160)?.asImageBitmap() } }
    }
    ListRow(inv.vendorName ?: "Unknown vendor", modifier, onClick = onOpen, height = 58.dp,
        line = listOfNotNull(if (changed) "Changes not saved" else null, inv.day.ifBlank { null }?.let(::shortDay), inv.category, inv.description).joinToString(" · "), lineColor = if (changed) MaterialTheme.tones.due else c.onSurfaceVariant,
        lead = {
            Box(Modifier.size(40.dp).framed(10.dp).background(c.surfaceVariant), contentAlignment = Alignment.Center) {
                if (thumb != null) Image(thumb, null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                else Icon(Icons.AutoMirrored.Outlined.ReceiptLong, null, tint = c.outline, modifier = Modifier.size(20.dp))
            }
        },
        end = {
            Column(Modifier.padding(start = 12.dp), horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(money(inv.amount, inv.currency), style = MaterialTheme.typography.titleMedium.figures, maxLines = 1)
                StatusTag(inv.status, inv.status)
            }
        })
}

