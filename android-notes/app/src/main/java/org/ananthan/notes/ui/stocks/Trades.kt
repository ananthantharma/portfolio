package org.ananthan.notes.ui.stocks

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.DriveFileRenameOutline
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.FileUpload
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenu
import androidx.compose.material3.ExposedDropdownMenuAnchorType
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FilterChip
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import org.ananthan.notes.stocks.ImportResult
import org.ananthan.notes.stocks.NO_PORTFOLIO
import org.ananthan.notes.stocks.Quote
import org.ananthan.notes.stocks.Txn
import org.ananthan.notes.stocks.TxnInput
import org.ananthan.notes.stocks.currencyOf
import org.ananthan.notes.stocks.money
import org.ananthan.notes.stocks.num
import org.ananthan.notes.stocks.tradeInfo
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

/** A portfolio's name as shown ("" is trades with none). */
fun portfolioLabel(p: String) = if (p == NO_PORTFOLIO) "No portfolio" else p

/** All · TFSA · Combined … (shown once there's a named portfolio). */
@Composable
fun PortfolioChips(portfolios: List<String>, selected: String?, onSelect: (String?) -> Unit, modifier: Modifier = Modifier) {
    if (portfolios.none { it != NO_PORTFOLIO }) return
    Row(modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        FilterChip(selected == null, onClick = { onSelect(null) }, label = { Text("All portfolios") })
        portfolios.forEach { p -> FilterChip(selected == p, onClick = { onSelect(p) }, label = { Text(portfolioLabel(p)) }) }
    }
}

fun tradeWhat(t: Txn, cur: String) = when (t.type) {
    "buy" -> "Bought ${num(t.quantity, 6)} at ${money(t.price, currency = cur)}"
    "sell" -> "Sold ${num(t.quantity, 6)} at ${money(t.price, currency = cur)}"
    "dividend" -> "Dividend ${money(t.price, currency = cur)}"
    else -> "Split ${num(t.quantity)}-for-1"
}

/** One trade in a list; tap for its details. */
@Composable
fun TradeRow(t: Txn, showSymbol: Boolean, onClick: () -> Unit) {
    val cur = currencyOf(t.symbol)
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).clickable(onClick = onClick).padding(vertical = 8.dp, horizontal = 4.dp),
        verticalAlignment = Alignment.CenterVertically) {
        if (showSymbol) TickerBadge(t.symbol, 34)
        Column(Modifier.weight(1f).padding(start = if (showSymbol) 12.dp else 0.dp)) {
            Text((if (showSymbol) "${t.symbol} · " else "") + tradeWhat(t, cur), style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(listOfNotNull(day(t.date), t.account.ifBlank { null }, t.fees.takeIf { it > 0 }?.let { "fees ${money(it, currency = cur)}" }).joinToString(" · "),
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        val amount = when (t.type) { "buy" -> -(t.quantity * t.price + t.fees); "sell" -> t.quantity * t.price - t.fees; "dividend" -> t.price - t.fees; else -> null }
        amount?.let { Text(money(it, sign = true, currency = cur), style = MaterialTheme.typography.labelLarge,
            color = if (it < 0) MaterialTheme.colorScheme.onSurface else gainColor(1.0)) }
    }
}

/** A trade's details, worked out in its own portfolio: what it cost or brought in, the gain, shares left. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TradeDetailSheet(t: Txn, all: List<Txn>, quote: Quote?, name: String?, onEdit: () -> Unit, onDelete: () -> Unit, onDismiss: () -> Unit) {
    val cur = currencyOf(t.symbol)
    val info = remember(t, all, quote) { tradeInfo(t, all, quote) }
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = MaterialTheme.colorScheme.background) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).navigationBarsPadding().padding(bottom = 16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                TickerBadge(t.symbol, 44)
                Column(Modifier.padding(start = 12.dp)) {
                    Text(tradeWhat(t, cur), style = MaterialTheme.typography.titleMedium)
                    Text(listOfNotNull(t.symbol, name).joinToString(" · "), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            val rows = buildList {
                add(Triple("Date", day(t.date), null))
                add(Triple("Portfolio", portfolioLabel(t.account.trim()), null))
                if (t.type == "buy" || t.type == "sell") {
                    add(Triple("Shares", num(t.quantity, 6), null))
                    add(Triple("Price per share", money(t.price, currency = cur), null))
                }
                if (t.type != "split") add(Triple(if (t.type == "dividend") "Tax withheld" else "Fees", money(t.fees, currency = cur), null))
                when (t.type) {
                    "buy" -> {
                        add(Triple("Total paid", money(info.amount, currency = cur), null))
                        info.worthNow?.let { add(Triple("Those shares now", money(it, currency = cur), null)) }
                        info.sinceBought?.let { add(Triple("Change since bought", money(it, sign = true, currency = cur) + "  (" +
                            org.ananthan.notes.stocks.pct(it / info.amount * 100) + ")", gainColor(it))) }
                    }
                    "sell" -> {
                        add(Triple("Received", money(info.amount, currency = cur), null))
                        info.avgCostBefore?.let { add(Triple("Average cost then", money(it, currency = cur), null)) }
                        info.realized?.let { add(Triple("Realised gain", money(it, sign = true, currency = cur), gainColor(it))) }
                    }
                    "dividend" -> add(Triple("Received", money(info.amount, currency = cur), null))
                    else -> add(Triple("Ratio", "${num(t.quantity)}-for-1", null))
                }
                add(Triple("Shares held after", num(info.sharesAfter, 6), null))
            }
            Column(Modifier.fillMaxWidth().padding(top = 14.dp).clip(RoundedCornerShape(16.dp)).background(MaterialTheme.colorScheme.surfaceContainerLowest).padding(vertical = 6.dp)) {
                rows.forEach { (label, value, color) ->
                    Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 7.dp)) {
                        Text(label, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f))
                        Text(value, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium, color = color ?: MaterialTheme.colorScheme.onSurface)
                    }
                }
            }
            if (t.notes.isNotBlank()) Text(t.notes, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(top = 12.dp))
            if (t.type == "sell") Text("Gains use the average cost of the shares held in this portfolio (the way Canadian ACB works).",
                style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.outline, modifier = Modifier.padding(top = 10.dp))
            Row(Modifier.fillMaxWidth().padding(top = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedButton(onClick = onDelete, modifier = Modifier.weight(1f)) { Icon(Icons.Outlined.DeleteOutline, null); Text("  Delete") }
                Button(onClick = onEdit, modifier = Modifier.weight(1f)) { Icon(Icons.Outlined.Edit, null); Text("  Edit") }
            }
        }
    }
}

@Composable
fun ConfirmDeleteTrade(t: Txn, onDelete: () -> Unit, onKeep: () -> Unit) {
    AlertDialog(onDismissRequest = onKeep,
        title = { Text("Delete this trade?") },
        text = { Text("${tradeWhat(t, currencyOf(t.symbol))} on ${day(t.date)}. This also removes it on the website.") },
        confirmButton = { TextButton(onClick = onDelete) { Text("Delete") } },
        dismissButton = { TextButton(onClick = onKeep) { Text("Keep") } })
}

private val types = listOf("buy" to "Buy", "sell" to "Sell", "dividend" to "Dividend", "split" to "Split")

/**
 * Record or change a trade. [existing] fills it in for an edit. [symbol] fixes the stock (on its page);
 * otherwise it's typed, with [symbols] offered. [portfolios] are offered for the portfolio, or a new name.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TradeEditor(existing: Txn?, symbol: String?, symbols: List<String>, portfolios: List<String>, defaultPortfolio: String?,
                onDismiss: () -> Unit, onSave: (TxnInput) -> Unit) {
    fun n(d: Double) = if (d == 0.0) "" else num(d, 6).replace(",", "")
    var sym by rememberSaveable { mutableStateOf(existing?.symbol ?: symbol.orEmpty()) }
    var type by rememberSaveable { mutableStateOf(existing?.type ?: "buy") }
    var qty by rememberSaveable { mutableStateOf(existing?.let { n(it.quantity) }.orEmpty()) }
    var price by rememberSaveable { mutableStateOf(existing?.let { n(it.price) }.orEmpty()) }
    var fees by rememberSaveable { mutableStateOf(existing?.let { n(it.fees) }.orEmpty()) }
    var date by rememberSaveable { mutableStateOf(existing?.date ?: LocalDate.now().toString()) }
    var account by rememberSaveable { mutableStateOf(existing?.account ?: defaultPortfolio.orEmpty()) }
    var notes by rememberSaveable { mutableStateOf(existing?.notes.orEmpty()) }
    var picking by remember { mutableStateOf(false) }
    val cur = currencyOf(sym.ifBlank { "X" })
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = MaterialTheme.colorScheme.background) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).imePadding().navigationBarsPadding().padding(bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(if (existing != null) "Edit trade" else "Record a trade" + (symbol?.let { " · $it" } ?: ""), style = MaterialTheme.typography.headlineSmall)
            if (symbol == null || existing != null) Suggest(if (existing != null) "Ticker" else "Stock (e.g. AAPL, GOOG.NE)", sym, { sym = it.uppercase().trim() }, symbols, KeyboardCapitalization.Characters)
            if (existing != null && sym != existing.symbol) Text("Only this trade moves to $sym. To change the ticker on every trade, use Change ticker.",
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                types.forEachIndexed { i, (k, label) -> SegmentedButton(type == k, { type = k }, SegmentedButtonDefaults.itemShape(i, types.size)) { Text(label) } }
            }
            val numbers = KeyboardOptions(keyboardType = KeyboardType.Decimal)
            if (type == "buy" || type == "sell" || type == "split") OutlinedTextField(qty, { qty = it }, Modifier.fillMaxWidth(), singleLine = true, keyboardOptions = numbers,
                label = { Text(if (type == "split") "Ratio (2 = 2-for-1)" else "Shares") })
            if (type != "split") OutlinedTextField(price, { price = it }, Modifier.fillMaxWidth(), singleLine = true, keyboardOptions = numbers,
                label = { Text(if (type == "dividend") "Total received ($cur)" else "Price per share ($cur)") })
            if (type != "split") OutlinedTextField(fees, { fees = it }, Modifier.fillMaxWidth(), singleLine = true, keyboardOptions = numbers,
                label = { Text(if (type == "dividend") "Tax withheld (optional)" else "Fees (optional)") })
            OutlinedButton(onClick = { picking = true }, modifier = Modifier.fillMaxWidth()) { Text("Date: ${day(date)}") }
            Suggest("Portfolio (e.g. TFSA)", account, { account = it }, portfolios.filter { it != NO_PORTFOLIO }, KeyboardCapitalization.Words)
            OutlinedTextField(notes, { notes = it }, Modifier.fillMaxWidth(), label = { Text("Notes (optional)") })
            val q = qty.toDoubleOrNull() ?: 0.0; val pr = price.toDoubleOrNull() ?: 0.0; val f = fees.toDoubleOrNull() ?: 0.0
            val ok = Regex("^[A-Z0-9.\\-^:]{1,15}$").matches(sym) && f >= 0 && when (type) { "split" -> q > 0; "dividend" -> pr > 0; else -> q > 0 && pr > 0 }
            Button(onClick = { onSave(TxnInput(sym, type, if (type == "dividend") 0.0 else q, if (type == "split") 0.0 else pr, if (type == "split") 0.0 else f,
                date, account.trim(), notes.trim())) },
                enabled = ok, shape = RoundedCornerShape(50), modifier = Modifier.fillMaxWidth().height(50.dp)) { Text(if (existing == null) "Save trade" else "Save changes") }
        }
    }
    if (picking) {
        val state = rememberDatePickerState(initialSelectedDateMillis = LocalDate.parse(date).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli())
        DatePickerDialog(onDismissRequest = { picking = false },
            confirmButton = { TextButton(onClick = { state.selectedDateMillis?.let { date = Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate().toString() }; picking = false }) { Text("OK") } },
            dismissButton = { TextButton(onClick = { picking = false }) { Text("Cancel") } }) { DatePicker(state) }
    }
}

/** A text field that offers matching choices as you type (a new value is fine too). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Suggest(label: String, value: String, onChange: (String) -> Unit, options: List<String>, caps: KeyboardCapitalization) {
    var open by remember { mutableStateOf(false) }
    val matches = options.filter { it.contains(value, ignoreCase = true) && it != value }.take(8)
    ExposedDropdownMenuBox(open && matches.isNotEmpty(), { open = it }) {
        OutlinedTextField(value, { onChange(it); open = true }, label = { Text(label) }, singleLine = true,
            keyboardOptions = KeyboardOptions(capitalization = caps),
            trailingIcon = { if (options.isNotEmpty()) ExposedDropdownMenuDefaults.TrailingIcon(open) },
            modifier = Modifier.fillMaxWidth().menuAnchor(ExposedDropdownMenuAnchorType.PrimaryEditable))
        if (matches.isNotEmpty()) ExposedDropdownMenu(open, { open = false }) {
            matches.forEach { o -> DropdownMenuItem(text = { Text(o) }, onClick = { onChange(o); open = false }) }
        }
    }
}

/**
 * A company changed its ticker: move every trade from one ticker to another in one go, in all portfolios
 * or just one. [from] fixes the old ticker (on its own page); otherwise it's picked from those with trades.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ChangeTickerSheet(trades: List<Txn>, from: String?, onRename: (from: String, to: String, account: String?) -> Unit, onDismiss: () -> Unit) {
    val symbols = remember(trades) { trades.groupingBy { it.symbol }.eachCount().entries.sortedByDescending { it.value }.map { it.key } }
    var old by rememberSaveable { mutableStateOf(from ?: symbols.firstOrNull().orEmpty()) }
    var new by rememberSaveable { mutableStateOf("") }
    var scope by rememberSaveable { mutableStateOf<String?>(null) } // null = every portfolio
    var picking by remember { mutableStateOf(false) }
    val ofOld = trades.filter { it.symbol == old }
    val portfolios = ofOld.map { it.account.trim() }.distinct().sortedBy { if (it == NO_PORTFOLIO) "\uFFFF" else it }
    if (scope != null && scope !in portfolios) scope = null
    val count = ofOld.count { scope == null || it.account.trim() == scope }
    val valid = Regex("^[A-Z0-9.\\-^:]{1,15}$").matches(new) && new != old
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = MaterialTheme.colorScheme.background) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).imePadding().navigationBarsPadding().padding(bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Change ticker", style = MaterialTheme.typography.headlineSmall)
            Text("When a company's ticker changes, move its whole history in one go. Its watchlist entry, notes and alerts move too.",
                style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            if (from == null) {
                ExposedDropdownMenuBox(picking, { picking = it }) {
                    OutlinedTextField(old, {}, readOnly = true, label = { Text("Old ticker") }, singleLine = true,
                        trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(picking) },
                        modifier = Modifier.fillMaxWidth().menuAnchor(ExposedDropdownMenuAnchorType.PrimaryNotEditable))
                    ExposedDropdownMenu(picking, { picking = false }) {
                        symbols.forEach { s -> DropdownMenuItem(text = { Text("$s  ·  ${trades.count { it.symbol == s }} trades") }, onClick = { old = s; picking = false }) }
                    }
                }
            } else OutlinedTextField(old, {}, readOnly = true, enabled = false, label = { Text("Old ticker") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(new, { new = it.uppercase().trim() }, label = { Text("New ticker (e.g. GOOGL, META, BN.TO)") }, singleLine = true,
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters), isError = new.isNotEmpty() && !valid,
                supportingText = if (new == old && new.isNotEmpty()) ({ Text("That's already the ticker") }) else null, modifier = Modifier.fillMaxWidth())
            if (portfolios.size > 1) {
                Text("Which trades", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(scope == null, onClick = { scope = null }, label = { Text("All portfolios") })
                    portfolios.forEach { p -> FilterChip(scope == p, onClick = { scope = p }, label = { Text(portfolioLabel(p)) }) }
                }
            }
            Text(when {
                old.isEmpty() -> "No trades yet."
                valid -> "$count trade${if (count == 1) "" else "s"} move from $old to $new" + (scope?.let { " in ${portfolioLabel(it)}" } ?: "") + "."
                else -> "$count trade${if (count == 1) "" else "s"} in $old" + (scope?.let { " · ${portfolioLabel(it)}" } ?: "") + "."
            }, style = MaterialTheme.typography.bodyLarge)
            Button(onClick = { onRename(old, new, scope) }, enabled = valid && count > 0, shape = RoundedCornerShape(50), modifier = Modifier.fillMaxWidth().height(50.dp)) {
                Text(if (count > 0 && valid) "Move $count trade${if (count == 1) "" else "s"} to $new" else "Change ticker")
            }
        }
    }
}

data class TradesActions(
    val onBack: () -> Unit = {},
    val onPortfolio: (String?) -> Unit = {},
    val onAdd: (TxnInput) -> Unit = {},
    val onEdit: (String, TxnInput) -> Unit = { _, _ -> },
    val onDelete: (String) -> Unit = {},
    /** Pick a file; its text comes back through [onPreviewImport]. */
    val onPickFile: () -> Unit = {},
    val onConfirmImport: () -> Unit = {},
    val onCancelImport: () -> Unit = {},
    val onOpenStock: (String) -> Unit = {},
    val onMessageShown: () -> Unit = {},
    val onRename: (from: String, to: String, account: String?) -> Unit = { _, _, _ -> },
)

/** Every trade in the portfolio, newest first, grouped by year; add, edit, delete and import from here. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TradesScreen(ui: StocksUi, a: TradesActions, startRenaming: Boolean = false) {
    var renaming by rememberSaveable { mutableStateOf(startRenaming) }
    var query by rememberSaveable { mutableStateOf("") }
    var adding by rememberSaveable { mutableStateOf(false) }
    var showing by rememberSaveable { mutableStateOf<String?>(null) }
    var editing by rememberSaveable { mutableStateOf<String?>(null) }
    var deleting by remember { mutableStateOf<Txn?>(null) }
    val snack = remember { SnackbarHostState() }
    LaunchedEffect(ui.message) { ui.message?.let { snack.showSnackbar(it); a.onMessageShown() } }
    val list = ui.trades.filter { query.isBlank() || it.symbol.contains(query.trim(), ignoreCase = true) || (ui.names[it.symbol]?.contains(query.trim(), ignoreCase = true) == true) }
    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = { SnackbarHost(snack) },
        topBar = {
            TopAppBar(title = { Column { Text("Trades", style = MaterialTheme.typography.titleLarge)
                Text("${ui.trades.size} in ${ui.portfolio?.let(::portfolioLabel) ?: "all portfolios"}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) } },
                navigationIcon = { IconButton(onClick = a.onBack) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Back") } },
                actions = {
                    IconButton(onClick = { renaming = true }, enabled = ui.allTrades.isNotEmpty()) { Icon(Icons.Outlined.DriveFileRenameOutline, "Change ticker") }
                    TextButton(onClick = a.onPickFile) { Icon(Icons.Outlined.FileUpload, null); Text(" Import") }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.background))
        },
        floatingActionButton = {
            ExtendedFloatingActionButton(onClick = { adding = true }, shape = RoundedCornerShape(50), containerColor = MaterialTheme.colorScheme.primary,
                contentColor = MaterialTheme.colorScheme.onPrimary, icon = { Icon(Icons.Outlined.Add, null) }, text = { Text("Add trade") })
        },
    ) { pad ->
        LazyColumn(Modifier.fillMaxSize().padding(pad), contentPadding = PaddingValues(start = 20.dp, end = 20.dp, bottom = 110.dp)) {
            if (ui.busy) item { LinearProgressIndicator(Modifier.fillMaxWidth()) }
            item { PortfolioChips(ui.portfolios, ui.portfolio, a.onPortfolio, Modifier.padding(bottom = 8.dp)) }
            item {
                OutlinedTextField(query, { query = it }, placeholder = { Text("Find a stock") }, singleLine = true, leadingIcon = { Icon(Icons.Outlined.Search, null) },
                    shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth().padding(bottom = 6.dp))
            }
            if (list.isEmpty()) item {
                Text(if (ui.trades.isEmpty()) "No trades yet. Add one, or import a history exported from another app (CSV)." else "No trades match.",
                    style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 30.dp))
            }
            list.groupBy { it.date.take(4) }.forEach { (year, trades) ->
                item(key = "y$year") { Text(year, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary, modifier = Modifier.padding(top = 14.dp, bottom = 2.dp)) }
                items(trades, key = { it.id }) { t -> TradeRow(t, showSymbol = true) { showing = t.id } }
            }
        }
    }
    ui.allTrades.firstOrNull { it.id == showing }?.let { t ->
        TradeDetailSheet(t, ui.allTrades, ui.quotes[t.symbol], ui.names[t.symbol], onEdit = { showing = null; editing = t.id },
            onDelete = { showing = null; deleting = t }, onDismiss = { showing = null })
    }
    ui.allTrades.firstOrNull { it.id == editing }?.let { t ->
        TradeEditor(t, t.symbol, tickers(ui), ui.portfolios, null, onDismiss = { editing = null }) { a.onEdit(t.id, it); editing = null }
    }
    if (renaming) ChangeTickerSheet(ui.allTrades, null, onRename = { f, to, acc -> a.onRename(f, to, acc); renaming = false }, onDismiss = { renaming = false })
    if (adding) TradeEditor(null, null, tickers(ui), ui.portfolios, ui.portfolio?.takeIf { it != NO_PORTFOLIO },
        onDismiss = { adding = false }) { a.onAdd(it); adding = false }
    deleting?.let { t -> ConfirmDeleteTrade(t, onDelete = { a.onDelete(t.id); deleting = null }, onKeep = { deleting = null }) }
    ui.importing?.let { r -> ImportSheet(r, ui.busy, a.onConfirmImport, a.onCancelImport) }
}

/** Tickers to offer: the watchlist and every ticker with trades. */
fun tickers(ui: StocksUi) = (ui.watchlist.map { it.symbol } + ui.allTrades.map { it.symbol }).distinct()

/** What a file would add, per portfolio, and the rows it can't use. Nothing is saved until Import. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ImportSheet(r: ImportResult, busy: Boolean, onConfirm: () -> Unit, onCancel: () -> Unit) {
    ModalBottomSheet(onDismissRequest = onCancel, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = MaterialTheme.colorScheme.background) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).navigationBarsPadding().padding(bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Import trades", style = MaterialTheme.typography.headlineSmall)
            Text(when {
                r.toAdd == 0 && r.alreadyImported > 0 -> "Everything in this file is already in your portfolio."
                r.toAdd == 0 -> "Nothing in this file can be imported."
                else -> "${r.toAdd} trade${if (r.toAdd == 1) "" else "s"} to add" + (if (r.alreadyImported > 0) " · ${r.alreadyImported} already imported" else "")
            }, style = MaterialTheme.typography.bodyLarge)
            r.portfolios.forEach { (p, count) ->
                Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(MaterialTheme.colorScheme.surfaceContainerLowest).padding(12.dp)) {
                    Text(portfolioLabel(p), style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f))
                    Text("$count trade${if (count == 1) "" else "s"}", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            val bySymbol = r.trades.groupBy { it.symbol }
            if (bySymbol.isNotEmpty()) Text(bySymbol.entries.joinToString(" · ") { (s, l) -> "$s ${l.size}" },
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            if (r.problems.isNotEmpty()) {
                Text("Left out", style = MaterialTheme.typography.titleSmall, modifier = Modifier.padding(top = 6.dp))
                r.problems.forEach { Text("• $it", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
            }
            Text("Sell All rows become every share held in that portfolio on that day. Importing the same file again adds nothing twice.",
                style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.outline)
            if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            Row(Modifier.fillMaxWidth().padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedButton(onClick = onCancel, modifier = Modifier.weight(1f)) { Text("Cancel") }
                Button(onClick = onConfirm, enabled = r.toAdd > 0 && !busy, modifier = Modifier.weight(1f)) { Text("Import ${r.toAdd}") }
            }
        }
    }
}

internal fun day(d: String) = runCatching { LocalDate.parse(d).format(DateTimeFormatter.ofPattern("d MMM yyyy")) }.getOrDefault(d)

