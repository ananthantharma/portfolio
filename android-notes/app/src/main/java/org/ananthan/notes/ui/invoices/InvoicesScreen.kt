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
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.EditNote
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material.icons.outlined.ReceiptLong
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SmallFloatingActionButton
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.ananthan.notes.invoices.InvoiceDto
import org.ananthan.notes.invoices.InvoiceFields
import org.ananthan.notes.invoices.InvoiceSummary
import java.io.File
import java.text.NumberFormat
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Currency
import java.util.Locale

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

internal val Paid = Color(0xFF3F7D66)
internal val Due = Color(0xFFB07A1E)
internal val Late = Color(0xFFB5473A)
internal fun statusColor(s: String) = when (s) { "Paid" -> Paid; "Overdue" -> Late; else -> Due }

internal fun money(n: Double?, currency: String? = "CAD"): String {
    if (n == null) return "—"
    val f = NumberFormat.getCurrencyInstance(Locale.CANADA)
    runCatching { f.currency = Currency.getInstance(currency?.takeIf { it.length == 3 } ?: "CAD") }
    return f.format(n)
}

internal fun shortDay(day: String): String =
    runCatching { LocalDate.parse(day).format(DateTimeFormatter.ofPattern("MMM d, yyyy", Locale.CANADA)) }.getOrDefault(day)

/** Invoices: snap a bill (or pick a picture) and Gemini fills it in; the picture is kept in Google Drive. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun InvoicesScreen(ui: InvoicesUi, a: InvoicesActions) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val snackbar = remember { SnackbarHostState() }
    var opened by remember { mutableStateOf<String?>(null) }
    var refreshing by remember { mutableStateOf(false) }

    fun take(bytes: ByteArray, mime: String) = scope.launch {
        val prepared = withContext(Dispatchers.Default) { runCatching { InvoicePictures.prepare(bytes) }.getOrNull() }
        if (prepared == null) snackbar.showSnackbar("Couldn’t open that picture. Try a JPG or PNG.")
        else a.onPicture(bytes, mime, prepared.scanJpeg, prepared.thumbJpeg)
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

    LaunchedEffect(ui.message) { ui.message?.let { snackbar.showSnackbar(it); a.onMessageShown() } }
    val list = rememberLazyListState()
    LaunchedEffect(list, ui.next) {
        snapshotFlow { list.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0 }.collect { last ->
            if (ui.next != null && last >= list.layoutInfo.totalItemsCount - 6) a.onMore()
        }
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = { SnackbarHost(snackbar) },
        floatingActionButton = {
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                SmallFloatingActionButton(onClick = { gallery.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
                    containerColor = MaterialTheme.colorScheme.primaryContainer, contentColor = MaterialTheme.colorScheme.onPrimaryContainer) {
                    Icon(Icons.Outlined.Image, "Choose a picture of an invoice")
                }
                FloatingActionButton(onClick = ::takePhoto, containerColor = MaterialTheme.colorScheme.primary,
                    contentColor = MaterialTheme.colorScheme.onPrimary, shape = CircleShape) {
                    Icon(Icons.Outlined.PhotoCamera, "Take a photo of an invoice")
                }
            }
        },
    ) { pad ->
        PullToRefreshBox(refreshing, onRefresh = { refreshing = true; a.onRefresh(); scope.launch { kotlinx.coroutines.delay(900); refreshing = false } },
            modifier = Modifier.padding(pad).fillMaxSize()) {
            LazyColumn(state = list, contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 140.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxSize()) {
                item(key = "header") { Header(onManual = a.onManual) }
                item(key = "years") { Years(ui, a.onYear) }
                item(key = "summary") { SummaryCard(ui.summary, ui.year) }
                item(key = "search") {
                    OutlinedTextField(ui.query, a.onQuery, Modifier.fillMaxWidth(), singleLine = true, shape = RoundedCornerShape(14.dp),
                        placeholder = { Text("Search invoices") },
                        leadingIcon = { Icon(Icons.Outlined.Search, null) },
                        trailingIcon = { if (ui.query.isNotEmpty()) IconButton(onClick = { a.onQuery("") }) { Icon(Icons.Outlined.Close, "Clear search") } })
                }
                when {
                    ui.error != null && ui.items.isEmpty() -> item(key = "error") { Note(ui.error, error = true) }
                    ui.loading && ui.items.isEmpty() -> item(key = "loading") { LinearProgressIndicator(Modifier.fillMaxWidth().padding(top = 12.dp)) }
                    ui.items.isEmpty() -> item(key = "empty") {
                        Note(if (ui.query.isNotBlank()) "Nothing matches “${ui.query.trim()}”." else "No invoices yet. Tap the camera to snap a bill; Gemini fills in the details.")
                    }
                    else -> {
                        item(key = "count") {
                            Text("${ui.total} invoice${if (ui.total == 1) "" else "s"}", style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 4.dp))
                        }
                        items(ui.items, key = { it.id }) { inv -> InvoiceRow(inv, a) { opened = inv.id } }
                        if (ui.next != null) item(key = "more") {
                            Box(Modifier.fillMaxWidth().padding(8.dp), contentAlignment = Alignment.Center) {
                                TextButton(onClick = a.onMore, enabled = !ui.loadingMore) { Text(if (ui.loadingMore) "Loading…" else "Show more (${ui.total - ui.items.size} left)") }
                            }
                        }
                    }
                }
            }
        }
    }

    ui.draft?.let { AddInvoiceSheet(it, a) }
    ui.items.firstOrNull { it.id == opened }?.let { inv -> InvoiceDetailSheet(inv, a) { opened = null } }
}

@Composable
private fun Header(onManual: () -> Unit) {
    androidx.compose.foundation.layout.Row(Modifier.statusBarsPadding().padding(top = 12.dp, bottom = 2.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text("BILLS AND RECEIPTS", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
            Text("Invoices", style = MaterialTheme.typography.headlineSmall)
        }
        TextButton(onClick = onManual) { Icon(Icons.Outlined.EditNote, null, Modifier.size(18.dp)); Spacer(Modifier.width(4.dp)); Text("Type one in") }
    }
}

@Composable
private fun Years(ui: InvoicesUi, onYear: (String?) -> Unit) {
    val years = ui.summary?.years.orEmpty()
    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        item { FilterChip(ui.year == null, onClick = { onYear(null) }, label = { Text("All time") }) }
        items(years, key = { it.year }) { y ->
            FilterChip(ui.year == y.year, onClick = { onYear(y.year) }, label = {
                Text(y.year); Spacer(Modifier.width(6.dp))
                Text("${y.count}", color = MaterialTheme.colorScheme.onSurfaceVariant)
            })
        }
    }
}

@Composable
private fun SummaryCard(s: InvoiceSummary?, year: String?) {
    Surface(shape = RoundedCornerShape(18.dp), color = MaterialTheme.colorScheme.surfaceContainerLowest, modifier = Modifier.fillMaxWidth()) {
        if (s == null) { Box(Modifier.height(96.dp)); return@Surface }
        Column(Modifier.padding(16.dp)) {
            androidx.compose.foundation.layout.Row(verticalAlignment = Alignment.Bottom) {
                Column(Modifier.weight(1f)) {
                    Text("Spent, ${year ?: "all time"}", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text(money(s.total.amount), style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.SemiBold)
                    Text("${money(s.total.tax)} of it tax", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Column(horizontalAlignment = Alignment.End) {
                    Text("${s.total.count}", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
                    Text("invoices", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            androidx.compose.foundation.layout.Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf("Pending", "Overdue", "Paid").forEach { st -> s.statuses[st]?.takeIf { it > 0 }?.let { StatusPill("$it ${st.lowercase()}", st) } }
            }
            val top = s.categories.take(3)
            val max = top.maxOfOrNull { it.amount }?.takeIf { it > 0 } ?: 1.0
            if (top.isNotEmpty()) Column(Modifier.padding(top = 12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                top.forEach { c ->
                    androidx.compose.foundation.layout.Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(c.category, style = MaterialTheme.typography.bodySmall, modifier = Modifier.width(104.dp), maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Box(Modifier.weight(1f).height(6.dp).clip(CircleShape).background(MaterialTheme.colorScheme.surfaceVariant)) {
                            Box(Modifier.fillMaxWidth((c.amount / max).toFloat().coerceIn(0.04f, 1f)).height(6.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary))
                        }
                        Text(money(c.amount), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(start = 8.dp))
                    }
                }
            }
        }
    }
}

@Composable
internal fun StatusPill(text: String, status: String) {
    val c = statusColor(status)
    Text(text, color = c, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.SemiBold,
        modifier = Modifier.clip(RoundedCornerShape(6.dp)).background(c.copy(alpha = 0.12f)).padding(horizontal = 6.dp, vertical = 2.dp))
}

@Composable
private fun InvoiceRow(inv: InvoiceDto, a: InvoicesActions, onOpen: () -> Unit) {
    val thumb by produceState<ImageBitmap?>(null, inv.id, inv.updatedAt, inv.hasThumb) {
        value = if (!inv.hasThumb) null else a.thumb(inv)?.let { b -> withContext(Dispatchers.Default) { InvoicePictures.decode(b, 160)?.asImageBitmap() } }
    }
    Surface(shape = RoundedCornerShape(14.dp), color = MaterialTheme.colorScheme.surfaceContainerLowest, modifier = Modifier.fillMaxWidth().clickable(onClick = onOpen)) {
        androidx.compose.foundation.layout.Row(Modifier.padding(horizontal = 10.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(44.dp).clip(RoundedCornerShape(10.dp)).background(MaterialTheme.colorScheme.surfaceVariant), contentAlignment = Alignment.Center) {
                val t = thumb
                if (t != null) Image(t, null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                else Icon(Icons.Outlined.ReceiptLong, null, tint = MaterialTheme.colorScheme.outline, modifier = Modifier.size(20.dp))
            }
            Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                Text(inv.vendorName ?: "Unknown vendor", style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(listOfNotNull(shortDay(inv.day).takeIf { inv.day.isNotBlank() }, inv.category, inv.description).joinToString(" · "),
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(money(inv.amount, inv.currency), style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
                StatusPill(inv.status, inv.status)
            }
        }
    }
}

@Composable
private fun Note(text: String, error: Boolean = false) {
    Text(text, style = MaterialTheme.typography.bodyMedium, color = if (error) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
        textAlign = androidx.compose.ui.text.style.TextAlign.Center, modifier = Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 48.dp))
}
