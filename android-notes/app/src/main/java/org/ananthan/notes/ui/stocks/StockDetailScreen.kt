package org.ananthan.notes.ui.stocks

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.NotificationsNone
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import org.ananthan.notes.stocks.Rating
import org.ananthan.notes.stocks.StockAlert
import org.ananthan.notes.stocks.Txn
import org.ananthan.notes.stocks.TxnInput
import org.ananthan.notes.stocks.money
import org.ananthan.notes.stocks.num
import org.ananthan.notes.stocks.pct
import org.ananthan.notes.ui.theme.Paper
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

data class StockDetailActions(
    val onBack: () -> Unit = {},
    val onRange: (String) -> Unit = {},
    val onAddTrade: (TxnInput) -> Unit = {},
    val onDeleteTrade: (String) -> Unit = {},
    val onAddAlert: (String, Double) -> Unit = { _, _ -> },
    val onDeleteAlert: (String) -> Unit = {},
    val onFollow: () -> Unit = {},
    val onUnfollow: (withTrades: Boolean) -> Unit = {},
    val onMessageShown: () -> Unit = {},
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun StockDetailScreen(ui: StockDetailUi, actions: StockDetailActions) {
    val d = ui.detail
    val cur = d?.currency ?: org.ananthan.notes.stocks.currencyOf(ui.symbol)
    var trading by rememberSaveable { mutableStateOf(false) }
    var alerting by rememberSaveable { mutableStateOf(false) }
    var menu by remember { mutableStateOf(false) }
    var confirmUnfollow by remember { mutableStateOf(false) }
    var confirmTrade by remember { mutableStateOf<Txn?>(null) }
    val snack = remember { SnackbarHostState() }
    LaunchedEffect(ui.message) { ui.message?.let { snack.showSnackbar(it); actions.onMessageShown() } }

    Scaffold(
        snackbarHost = { SnackbarHost(snack) },
        topBar = {
            TopAppBar(
                title = { Column { Text(ui.symbol, style = MaterialTheme.typography.titleLarge); d?.profile?.name?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1) } } },
                navigationIcon = { IconButton(onClick = actions.onBack) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Back") } },
                actions = {
                    if (d != null && !d.following) TextButton(onClick = actions.onFollow) { Text("Follow") }
                    IconButton(onClick = { menu = true }) { Icon(Icons.Outlined.MoreVert, "More") }
                    DropdownMenu(menu, { menu = false }) {
                        DropdownMenuItem(text = { Text("Record a trade") }, onClick = { menu = false; trading = true })
                        DropdownMenuItem(text = { Text("Add a price alert") }, onClick = { menu = false; alerting = true })
                        if (d?.following == true) DropdownMenuItem(text = { Text("Stop following") }, onClick = { menu = false; confirmUnfollow = true })
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.background),
            )
        },
    ) { padding ->
        LazyColumn(Modifier.fillMaxSize().padding(padding), contentPadding = PaddingValues(start = 20.dp, end = 20.dp, bottom = 40.dp)) {
            if (ui.busy || (ui.loading && d == null)) item { LinearProgressIndicator(Modifier.fillMaxWidth()) }
            if (ui.noAccess) item { Text("Stocks isn't turned on for your account.", style = MaterialTheme.typography.bodyLarge, modifier = Modifier.padding(top = 24.dp)) }
            if (d == null) return@LazyColumn
            val q = d.quote
            item {
                Column(Modifier.padding(top = 4.dp)) {
                    Text(q?.let { money(it.c, currency = cur) } ?: "No price yet", style = MaterialTheme.typography.displaySmall, fontWeight = FontWeight.Light)
                    ChangeText(q?.d, q?.dp, cur)
                    if (ui.offline) Text("Offline — last prices seen", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.outline)
                }
            }
            item {
                Card {
                    LineChart(ui.chart, { money(it, currency = cur) }, height = 190.dp)
                    RangeChips(ui.range, actions.onRange, Modifier.padding(top = 8.dp))
                }
            }
            val p = ui.position
            item {
                Card(title = "Your position", action = "Record trade", onAction = { trading = true }) {
                    if (p == null || (p.shares == 0.0 && d.transactions.isEmpty())) {
                        Text("No trades yet. Record a buy to track this position.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    } else {
                        StatGrid(listOf(
                            Triple("Shares", num(p.shares, 6), null),
                            Triple("Market value", money(p.value, currency = cur), null),
                            Triple("Average cost", money(p.avgCost, currency = cur), null),
                            Triple("Today", money(p.dayChange, sign = true, currency = cur), gainColor(p.dayChange)),
                            Triple("Unrealised gain", "${money(p.gain, sign = true, currency = cur)} (${pct(p.gainPct)})", gainColor(p.gain)),
                            Triple("Realised gain", money(p.realized, sign = true, currency = cur), gainColor(p.realized)),
                            Triple("Dividends", money(p.dividends, currency = cur), null),
                            Triple("Total return", money(p.totalReturn, sign = true, currency = cur), gainColor(p.totalReturn)),
                        ))
                    }
                    if (d.transactions.isNotEmpty()) {
                        Text("TRADES", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 12.dp, bottom = 4.dp))
                        d.transactions.sortedByDescending { it.date }.forEach { t -> TradeLine(t, cur) { confirmTrade = t } }
                    }
                }
            }
            item {
                Card(title = "Price alerts", action = "Add alert", onAction = { alerting = true }) {
                    if (d.alerts.isEmpty()) Text("Get told when ${ui.symbol} goes above or below a price.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    d.alerts.forEach { a -> AlertLine(a, cur) { actions.onDeleteAlert(a.id) } }
                }
            }
            item {
                Card(title = "Key stats") {
                    val m = d::metric
                    StatGrid(listOfNotNull(
                        Triple("Open", q?.let { money(it.o, currency = cur) } ?: "—", null),
                        Triple("Previous close", q?.let { money(it.pc, currency = cur) } ?: "—", null),
                        Triple("Day range", q?.let { "${money(it.l, currency = cur)} – ${money(it.h, currency = cur)}" } ?: "—", null),
                        Triple("52-week range", if (m("52WeekLow") != null && m("52WeekHigh") != null) "${money(m("52WeekLow")!!, currency = cur)} – ${money(m("52WeekHigh")!!, currency = cur)}" else "—", null),
                        Triple("Market cap", d.profile.marketCap?.let { money(it * 1e6, compact = true, currency = cur) } ?: "—", null),
                        Triple("P/E (TTM)", m("peTTM")?.let { num(it) } ?: "—", null),
                        Triple("EPS (TTM)", m("epsTTM")?.let { money(it, currency = cur) } ?: "—", null),
                        Triple("Beta", m("beta")?.let { num(it) } ?: "—", null),
                        Triple("Dividend yield", m("dividendYieldIndicatedAnnual")?.let { "${num(it)}%" } ?: "—", null),
                        Triple("Year to date", pct(m("yearToDatePriceReturnDaily")), gainColor(m("yearToDatePriceReturnDaily"))),
                    ))
                }
            }
            d.recommendations.firstOrNull()?.takeIf { it.total > 0 }?.let { r -> item { Card(title = "Analyst ratings") { Ratings(r) } } }
            item {
                Card(title = "Fundamentals") {
                    Column { Fundamentals(d.fundNumbers(), d.financials, d.target, q?.c, cur, d.fundCurrency ?: cur) }
                }
            }
            item {
                val uri = LocalUriHandler.current
                Card(title = "About") {
                    StatGrid(listOf(
                        Triple("Exchange", d.profile.exchange ?: "—", null),
                        Triple("Industry", d.profile.industry ?: "—", null),
                        Triple("Country", d.profile.country ?: "—", null),
                        Triple("Listed", d.profile.ipo?.take(4) ?: "—", null),
                    ))
                    if (d.peers.isNotEmpty()) Text("Similar: " + d.peers.take(6).joinToString(" · "), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 6.dp))
                    d.profile.weburl?.takeIf { it.startsWith("https://") || it.startsWith("http://") }?.let { url ->
                        TextButton(onClick = { uri.openUri(url) }, contentPadding = PaddingValues(0.dp)) {
                            Icon(Icons.AutoMirrored.Outlined.OpenInNew, null, Modifier.padding(end = 6.dp)); Text("Company website")
                        }
                    }
                }
            }
        }
    }

    if (trading) TradeSheet(ui.symbol, cur, onDismiss = { trading = false }) { actions.onAddTrade(it); trading = false }
    if (alerting) AlertSheet(ui.symbol, d?.quote?.c, cur, onDismiss = { alerting = false }) { dir, price -> actions.onAddAlert(dir, price); alerting = false }
    confirmTrade?.let { t ->
        AlertDialog(onDismissRequest = { confirmTrade = null },
            title = { Text("Delete this trade?") },
            text = { Text("${t.type.replaceFirstChar { it.uppercase() }} on ${t.date}. This also removes it on the website.") },
            confirmButton = { TextButton(onClick = { actions.onDeleteTrade(t.id); confirmTrade = null }) { Text("Delete") } },
            dismissButton = { TextButton(onClick = { confirmTrade = null }) { Text("Keep") } })
    }
    if (confirmUnfollow) AlertDialog(onDismissRequest = { confirmUnfollow = false },
        title = { Text("Stop following ${ui.symbol}?") },
        text = { Text(if (d?.transactions.isNullOrEmpty()) "It leaves your watchlist." else "Keep its trades (your portfolio history stays right), or delete them too.") },
        confirmButton = { TextButton(onClick = { actions.onUnfollow(false); confirmUnfollow = false }) { Text(if (d?.transactions.isNullOrEmpty()) "Stop following" else "Keep trades") } },
        dismissButton = {
            if (!d?.transactions.isNullOrEmpty()) TextButton(onClick = { actions.onUnfollow(true); confirmUnfollow = false }) { Text("Delete trades too", color = MaterialTheme.colorScheme.error) }
            else TextButton(onClick = { confirmUnfollow = false }) { Text("Cancel") }
        })
}

@Composable
private fun Card(title: String? = null, action: String? = null, onAction: () -> Unit = {}, content: @Composable () -> Unit) {
    Surface(shape = RoundedCornerShape(20.dp), color = MaterialTheme.colorScheme.surfaceContainerLowest,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)), modifier = Modifier.fillMaxWidth().padding(top = 14.dp)) {
        Column(Modifier.padding(16.dp)) {
            if (title != null) Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(bottom = 6.dp)) {
                Text(title, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                if (action != null) TextButton(onClick = onAction) { Icon(Icons.Outlined.Add, null, Modifier.padding(end = 4.dp)); Text(action) }
            }
            content()
        }
    }
}

@Composable
private fun TradeLine(t: Txn, cur: String, onDelete: () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(vertical = 2.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            val what = when (t.type) {
                "buy" -> "Bought ${num(t.quantity, 6)} at ${money(t.price, currency = cur)}"
                "sell" -> "Sold ${num(t.quantity, 6)} at ${money(t.price, currency = cur)}"
                "dividend" -> "Dividend ${money(t.price, currency = cur)}"
                else -> "Split ${num(t.quantity)}-for-1"
            }
            Text(what, style = MaterialTheme.typography.bodyMedium)
            Text(listOfNotNull(day(t.date), t.account.ifBlank { null }, t.fees.takeIf { it > 0 }?.let { "fees ${money(it, currency = cur)}" }).joinToString(" · "),
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        IconButton(onClick = onDelete) { Icon(Icons.Outlined.DeleteOutline, "Delete trade", tint = MaterialTheme.colorScheme.outline) }
    }
}

@Composable
private fun AlertLine(a: StockAlert, cur: String, onDelete: () -> Unit) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Icon(Icons.Outlined.NotificationsNone, null, tint = MaterialTheme.colorScheme.primary)
        Spacer(Modifier.width(10.dp))
        Column(Modifier.weight(1f)) {
            Text("When it goes ${a.direction} ${money(a.price, currency = cur)}", style = MaterialTheme.typography.bodyMedium)
            a.triggeredAt?.let { Text("Went off at ${a.triggeredPrice?.let { p -> money(p, currency = cur) } ?: "—"}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary) }
        }
        IconButton(onClick = onDelete) { Icon(Icons.Outlined.DeleteOutline, "Delete alert", tint = MaterialTheme.colorScheme.outline) }
    }
}

/** Stacked bar: strong buy … strong sell, as on the website. */
@Composable
private fun Ratings(r: Rating) {
    val parts = listOf("Strong buy" to r.strongBuy, "Buy" to r.buy, "Hold" to r.hold, "Sell" to r.sell, "Strong sell" to r.strongSell)
    val colors = listOf(Color(0xFF2F7D55), Paper.Sage, Paper.Sand, Paper.Coral, MaterialTheme.colorScheme.error)
    Row(Modifier.fillMaxWidth().height(10.dp).clip(RoundedCornerShape(50))) {
        parts.forEachIndexed { i, (_, n) -> if (n > 0) Box(Modifier.weight(n.toFloat()).fillMaxSize().background(colors[i])) }
    }
    Spacer(Modifier.height(8.dp))
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        parts.forEachIndexed { i, (label, n) ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.padding(end = 4.dp).width(8.dp).height(8.dp).clip(RoundedCornerShape(50)).background(colors[i]))
                Text("$n", style = MaterialTheme.typography.labelMedium)
            }
        }
    }
    Text("${r.total} analysts · ${r.period}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.outline, modifier = Modifier.padding(top = 4.dp))
}

private val types = listOf("buy" to "Buy", "sell" to "Sell", "dividend" to "Dividend", "split" to "Split")

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun TradeSheet(symbol: String, cur: String, onDismiss: () -> Unit, onSave: (TxnInput) -> Unit) {
    var type by rememberSaveable { mutableStateOf("buy") }
    var qty by rememberSaveable { mutableStateOf("") }
    var price by rememberSaveable { mutableStateOf("") }
    var fees by rememberSaveable { mutableStateOf("") }
    var date by rememberSaveable { mutableStateOf(LocalDate.now().toString()) }
    var account by rememberSaveable { mutableStateOf("") }
    var picking by remember { mutableStateOf(false) }
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = MaterialTheme.colorScheme.background) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).imePadding().navigationBarsPadding().padding(bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Record a trade · $symbol", style = MaterialTheme.typography.headlineSmall)
            SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                types.forEachIndexed { i, (k, label) -> SegmentedButton(type == k, { type = k }, SegmentedButtonDefaults.itemShape(i, types.size)) { Text(label) } }
            }
            val numbers = KeyboardOptions(keyboardType = KeyboardType.Decimal)
            if (type == "buy" || type == "sell" || type == "split") OutlinedTextField(qty, { qty = it }, Modifier.fillMaxWidth(), singleLine = true, keyboardOptions = numbers,
                label = { Text(if (type == "split") "Ratio (2 = 2-for-1)" else "Shares") })
            if (type != "split") OutlinedTextField(price, { price = it }, Modifier.fillMaxWidth(), singleLine = true, keyboardOptions = numbers,
                label = { Text(if (type == "dividend") "Total received ($cur)" else "Price per share ($cur)") })
            if (type != "split") OutlinedTextField(fees, { fees = it }, Modifier.fillMaxWidth(), singleLine = true, keyboardOptions = numbers, label = { Text(if (type == "dividend") "Tax withheld (optional)" else "Fees (optional)") })
            OutlinedButton(onClick = { picking = true }, modifier = Modifier.fillMaxWidth()) { Text("Date: ${day(date)}") }
            OutlinedTextField(account, { account = it }, Modifier.fillMaxWidth(), singleLine = true, label = { Text("Account (optional, e.g. TFSA)") })
            val q = qty.toDoubleOrNull() ?: 0.0; val pr = price.toDoubleOrNull() ?: 0.0; val f = fees.toDoubleOrNull() ?: 0.0
            val ok = when (type) { "split" -> q > 0; "dividend" -> pr > 0; else -> q > 0 && pr > 0 }
            Button(onClick = { onSave(TxnInput(symbol, type, if (type == "dividend") 0.0 else q, if (type == "split") 0.0 else pr, f, date, account.trim())) },
                enabled = ok, shape = RoundedCornerShape(50), modifier = Modifier.fillMaxWidth().height(50.dp)) { Text("Save trade") }
        }
    }
    if (picking) {
        val state = rememberDatePickerState(initialSelectedDateMillis = LocalDate.parse(date).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli())
        DatePickerDialog(onDismissRequest = { picking = false },
            confirmButton = { TextButton(onClick = { state.selectedDateMillis?.let { date = Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate().toString() }; picking = false }) { Text("OK") } },
            dismissButton = { TextButton(onClick = { picking = false }) { Text("Cancel") } }) { DatePicker(state) }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AlertSheet(symbol: String, now: Double?, cur: String, onDismiss: () -> Unit, onSave: (String, Double) -> Unit) {
    var dir by rememberSaveable { mutableStateOf("above") }
    var price by rememberSaveable { mutableStateOf("") }
    ModalBottomSheet(onDismissRequest = onDismiss, containerColor = MaterialTheme.colorScheme.background) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp).imePadding().navigationBarsPadding().padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Price alert · $symbol", style = MaterialTheme.typography.headlineSmall)
            now?.let { Text("Now ${money(it, currency = cur)}. Checked at every price update.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
            SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                listOf("above" to "Goes above", "below" to "Goes below").forEachIndexed { i, (k, l) -> SegmentedButton(dir == k, { dir = k }, SegmentedButtonDefaults.itemShape(i, 2)) { Text(l) } }
            }
            OutlinedTextField(price, { price = it }, Modifier.fillMaxWidth(), singleLine = true, label = { Text("Price ($cur)") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
            val p = price.toDoubleOrNull()
            Button(onClick = { onSave(dir, p!!) }, enabled = p != null && p > 0, shape = RoundedCornerShape(50), modifier = Modifier.fillMaxWidth().height(50.dp)) { Text("Add alert") }
        }
    }
}

private fun day(d: String) = runCatching { LocalDate.parse(d).format(DateTimeFormatter.ofPattern("d MMM yyyy")) }.getOrDefault(d)
