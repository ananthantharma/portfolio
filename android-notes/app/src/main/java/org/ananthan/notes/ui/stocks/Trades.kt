package org.ananthan.notes.ui.stocks

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.DriveFileRenameOutline
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.FileUpload
import androidx.compose.material.icons.outlined.SearchOff
import androidx.compose.material.icons.outlined.SwapVert
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import kotlinx.serialization.json.add
import kotlinx.serialization.json.put
import org.ananthan.notes.stocks.ImportResult
import org.ananthan.notes.stocks.NO_PORTFOLIO
import org.ananthan.notes.stocks.Quote
import org.ananthan.notes.stocks.Txn
import org.ananthan.notes.stocks.TxnInput
import org.ananthan.notes.stocks.currencyOf
import org.ananthan.notes.stocks.money
import org.ananthan.notes.stocks.num
import org.ananthan.notes.stocks.pct
import org.ananthan.notes.stocks.tradeInfo
import org.ananthan.notes.ui.common.AddButton
import org.ananthan.notes.ui.common.AskFirst
import org.ananthan.notes.ui.common.ButtonShape
import org.ananthan.notes.ui.common.Chip
import org.ananthan.notes.ui.common.ChipLine
import org.ananthan.notes.ui.common.ChoiceField
import org.ananthan.notes.ui.common.DayField
import org.ananthan.notes.ui.common.Drafts
import org.ananthan.notes.ui.common.EmptyState
import org.ananthan.notes.ui.common.Fact
import org.ananthan.notes.ui.common.Frame
import org.ananthan.notes.ui.common.FrameTop
import org.ananthan.notes.ui.common.Line
import org.ananthan.notes.ui.common.LineButton
import org.ananthan.notes.ui.common.ListRow
import org.ananthan.notes.ui.common.MainButton
import org.ananthan.notes.ui.common.Say
import org.ananthan.notes.ui.common.SearchField
import org.ananthan.notes.ui.common.SectionLabel
import org.ananthan.notes.ui.common.Segments
import org.ananthan.notes.ui.common.Sheet
import org.ananthan.notes.ui.common.TopTool
import org.ananthan.notes.ui.common.WordField
import org.ananthan.notes.ui.common.dayText
import org.ananthan.notes.ui.common.rememberDrafts
import org.ananthan.notes.ui.common.shortDay
import org.ananthan.notes.ui.remember.matches

/** A portfolio's name as shown ("" is trades with none). */
fun portfolioLabel(p: String) = if (p == NO_PORTFOLIO) "No portfolio" else p

/** All, TFSA, RRSP … (shown once there is a named portfolio). */
@Composable
fun PortfolioChips(portfolios: List<String>, selected: String?, onSelect: (String?) -> Unit, modifier: Modifier = Modifier, side: Int = 16) {
    if (portfolios.none { it != NO_PORTFOLIO }) return
    ChipLine(modifier, side) {
        Chip(selected == null, { onSelect(null) }, "All portfolios")
        portfolios.forEach { p -> Chip(selected == p, { onSelect(p) }, portfolioLabel(p)) }
    }
}

fun tradeWhat(t: Txn, cur: String) = when (t.type) {
    "buy" -> "Bought ${num(t.quantity, 6)} at ${money(t.price, currency = cur)}"
    "sell" -> "Sold ${num(t.quantity, 6)} at ${money(t.price, currency = cur)}"
    "dividend" -> "Dividend ${money(t.price, currency = cur)}"
    else -> "Split ${num(t.quantity)}-for-1"
}

/** "1 trade", "3 trades" */
private fun trades(n: Int) = "$n trade${if (n == 1) "" else "s"}"

/** One trade in a list; tap for its details. With [showSymbol] it stands among other stocks, under its year. */
@Composable
fun TradeRow(t: Txn, showSymbol: Boolean, onClick: () -> Unit) {
    val cur = currencyOf(t.symbol)
    val amount = when (t.type) { "buy" -> -(t.quantity * t.price + t.fees); "sell" -> t.quantity * t.price - t.fees; "dividend" -> t.price - t.fees; else -> null }
    ListRow(tradeWhat(t, cur), onClick = onClick, height = 54.dp, lead = if (showSymbol) ({ TickerBadge(t.symbol) }) else null,
        line = listOfNotNull(if (showSymbol) t.symbol else null, if (showSymbol) shortDay(t.date) else dayText(t.date), t.account.ifBlank { null }, t.fees.takeIf { it > 0 }?.let { (if (t.type == "dividend") "tax " else "fees ") + money(it, currency = cur) }).joinToString(" · "),
        end = { if (amount != null) Box(Modifier.padding(start = 12.dp)) { Amount(money(amount, sign = true, currency = cur), if (amount < 0) MaterialTheme.colorScheme.onSurface else gainColor(amount)) } })
}

/** The trade on top of a screen: looked at, being changed, or about to go. What is typed waits in [drafts]. */
class OpenTrade(id: String? = null, step: String = SHOW, val drafts: Drafts<Map<String, String>> = Drafts()) {
    var id by mutableStateOf(id)
        private set
    var step by mutableStateOf(step)
        private set
    fun show(id: String) { this.id = id; step = SHOW }
    fun edit() { step = EDIT }
    fun askDelete() { step = DELETE }
    fun close() { id = null }
    companion object { const val SHOW = "show"; const val EDIT = "edit"; const val DELETE = "delete" }
}

@Composable
fun rememberOpenTrade(): OpenTrade {
    val drafts = rememberDrafts<Map<String, String>>()
    return rememberSaveable(saver = listSaver<OpenTrade, String?>({ listOf(it.id, it.step) }, { OpenTrade(it[0], it[1]!!, drafts) })) { OpenTrade(drafts = drafts) }
}

/** What opens over a list of trades: the details, the form, and the question before deleting. */
@Composable
fun TradeSheets(open: OpenTrade, all: List<Txn>, quotes: Map<String, Quote>, names: Map<String, String>, tickers: List<String>, portfolios: List<String>,
    onEdit: (String, TxnInput) -> Unit, onDelete: (String) -> Unit, onOpenStock: ((String) -> Unit)? = null) {
    val t = all.firstOrNull { it.id == open.id } ?: return
    when (open.step) {
        OpenTrade.EDIT -> TradeEditor(t, t.symbol, tickers, portfolios, null, open.drafts, open::close) { onEdit(t.id, it); open.close() }
        OpenTrade.DELETE -> AskFirst("Delete this trade?", "${tradeWhat(t, currencyOf(t.symbol))} on ${dayText(t.date)}. This also removes it on the website.", "Delete",
            onYes = { onDelete(t.id); open.close() }, onNo = open::close)
        else -> TradeDetailSheet(t, all, quotes[t.symbol], names[t.symbol], open::edit, open::askDelete, open::close, onOpenStock?.let { go -> { open.close(); go(t.symbol) } })
    }
}

/** A trade's details, worked out in its own portfolio: what it cost or brought in, the gain, shares left. */
@Composable
fun TradeDetailSheet(t: Txn, all: List<Txn>, quote: Quote?, name: String?, onEdit: () -> Unit, onDelete: () -> Unit, onDismiss: () -> Unit, onOpenStock: (() -> Unit)? = null) =
    Sheet(onDismiss) { TradeDetailBody(t, all, quote, name, onEdit, onDelete, onOpenStock) }

@Composable
internal fun ColumnScope.TradeDetailBody(t: Txn, all: List<Txn>, quote: Quote?, name: String?, onEdit: () -> Unit, onDelete: () -> Unit, onOpenStock: (() -> Unit)? = null) {
    val cur = currencyOf(t.symbol)
    val c = MaterialTheme.colorScheme
    val info = remember(t, all, quote) { tradeInfo(t, all, quote) }
    fun amount(v: Double, sign: Boolean = false) = money(v, sign = sign, currency = cur)
    Row(Modifier.fillMaxWidth().clip(ButtonShape).then(if (onOpenStock != null) Modifier.clickable(onClickLabel = "Open ${t.symbol}", onClick = onOpenStock) else Modifier).padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        TickerBadge(t.symbol, 44)
        Column(Modifier.weight(1f).padding(start = 12.dp)) {
            Text(tradeWhat(t, cur), style = MaterialTheme.typography.headlineSmall, modifier = Modifier.semantics { heading() })
            Text(listOfNotNull(t.symbol, name).joinToString(" · "), style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant)
        }
        if (onOpenStock != null) Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, null, Modifier.size(22.dp), tint = c.outline)
    }
    val rows = buildList<Triple<String, String, Double?>> {
        add(Triple("Date", dayText(t.date), null))
        add(Triple("Portfolio", portfolioLabel(t.account.trim()), null))
        if (t.type == "buy" || t.type == "sell") {
            add(Triple("Shares", num(t.quantity, 6), null))
            add(Triple("Price per share", amount(t.price), null))
        }
        if (t.type != "split") add(Triple(if (t.type == "dividend") "Tax withheld" else "Fees", amount(t.fees), null))
        when (t.type) {
            "buy" -> {
                add(Triple("Total paid", amount(info.amount), null))
                info.worthNow?.let { add(Triple("Those shares now", amount(it), null)) }
                info.sinceBought?.let { add(Triple("Change since bought", amount(it, sign = true) + " (${pct(it / info.amount * 100)})", it)) }
            }
            "sell" -> {
                add(Triple("Received", amount(info.amount), null))
                info.avgCostBefore?.let { add(Triple("Average cost then", amount(it), null)) }
                info.realized?.let { add(Triple("Gain on the sale", amount(it, sign = true), it)) }
            }
            "dividend" -> add(Triple("Received", amount(info.amount), null))
            else -> add(Triple("Ratio", "${num(t.quantity)}-for-1", null))
        }
        add(Triple("Shares held after", num(info.sharesAfter, 6), null))
    }
    Column(Modifier.padding(top = 8.dp)) {
        rows.forEachIndexed { i, (label, value, gain) -> if (i > 0) Line(); Fact(label, value, ink = gain?.let { gainColor(it) }, right = true) }
    }
    if (t.notes.isNotBlank()) { Line(); Text(t.notes, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(vertical = 10.dp)) }
    if (t.type == "sell") Text("Gains use the average cost of the shares held in this portfolio, the way Canada works out the adjusted cost base.", style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant, modifier = Modifier.padding(top = 8.dp))
    Row(Modifier.fillMaxWidth().padding(top = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        LineButton(onDelete, danger = true) { Say("Delete", Icons.Outlined.DeleteOutline) }
        MainButton(onEdit, Modifier.weight(1f)) { Say("Edit", Icons.Outlined.Edit) }
    }
}

// ---- The form -------------------------------------------------------------------------------------

private val TICKER = Regex("^[A-Z0-9.\\-^:]{1,15}$")
private val TYPES = listOf("buy" to "Buy", "sell" to "Sell", "dividend" to "Dividend", "split" to "Split")

/** A trade as it stands in the form, in words, so half a number is kept as it was typed. */
internal fun tradeForm(t: Txn?, symbol: String?, portfolio: String?, today: LocalDate = LocalDate.now()): Map<String, String> {
    fun n(d: Double?) = if (d == null || d == 0.0) "" else num(d, 6).replace(",", "")
    return mapOf("symbol" to (t?.symbol ?: symbol.orEmpty()), "type" to (t?.type ?: "buy"), "quantity" to n(t?.quantity), "price" to n(t?.price), "fees" to n(t?.fees),
        "date" to (t?.date ?: today.toString()), "account" to (t?.account ?: portfolio.orEmpty()), "notes" to t?.notes.orEmpty())
}

/** A number as people type or paste it: "1,234.50", "$12", "12,5". Null when it isn't one. */
internal fun typedNumber(s: String): Double? {
    val t = s.trim().trimStart('$').replace(" ", "")
    val plain = if (Regex("\\d{1,3}(,\\d{3})+(\\.\\d*)?").matches(t)) t.replace(",", "") else if ('.' in t) t else t.replace(',', '.')
    return plain.toDoubleOrNull()?.takeIf { it.isFinite() }
}

/** What has to be put right before the trade can be saved, by field. */
internal fun tradeProblems(form: Map<String, String>): Map<String, String> = buildMap {
    fun v(k: String) = form[k].orEmpty().trim()
    fun amount(k: String) { if ((typedNumber(v(k)) ?: 0.0) <= 0) put(k, if (v(k).isEmpty()) "Needed" else "That isn't an amount") }
    if (!TICKER.matches(v("symbol"))) put("symbol", if (v("symbol").isEmpty()) "Needed" else "That isn't a ticker")
    if (v("type") != "dividend") amount("quantity")
    if (v("type") != "split") {
        amount("price")
        if (v("fees").isNotEmpty() && (typedNumber(v("fees")) ?: -1.0) < 0) put("fees", "That isn't an amount")
    }
}

/** The trade the form describes, or null while something is missing. Only what its kind needs is sent. */
internal fun tradeFrom(form: Map<String, String>): TxnInput? {
    if (tradeProblems(form).isNotEmpty()) return null
    fun v(k: String) = form[k].orEmpty().trim()
    val type = v("type")
    return TxnInput(v("symbol"), type, if (type == "dividend") 0.0 else typedNumber(v("quantity"))!!, if (type == "split") 0.0 else typedNumber(v("price"))!!,
        if (type == "split") 0.0 else typedNumber(v("fees")) ?: 0.0, v("date"), v("account"), v("notes"))
}

/**
 * Record or change a trade. [existing] fills it in for an edit. [symbol] fixes the stock (on its page);
 * otherwise it's typed, with [symbols] offered. [portfolios] are offered for the portfolio, or a new name.
 */
@Composable
fun TradeEditor(existing: Txn?, symbol: String?, symbols: List<String>, portfolios: List<String>, defaultPortfolio: String?, drafts: Drafts<Map<String, String>>,
                onDismiss: () -> Unit, onSave: (TxnInput) -> Unit) {
    val id = existing?.id.orEmpty()
    val start = remember(existing, symbol, defaultPortfolio) { tradeForm(existing, symbol, defaultPortfolio) }
    val form = drafts[id] ?: start
    Sheet(onDismiss, if (existing != null) "Edit trade" else "Record a trade" + (symbol?.let { " of $it" } ?: ""),
        tools = { if (form != start) TextButton({ drafts[id] = null }) { Text(if (existing == null) "Clear" else "Undo changes") } }) {
        TradeFormBody(form, { drafts[id] = it }, existing, symbol, symbols, portfolios) { onSave(it); drafts[id] = null }
    }
}

@Composable
internal fun ColumnScope.TradeFormBody(form: Map<String, String>, onChange: (Map<String, String>) -> Unit, existing: Txn?, symbol: String?, symbols: List<String>, portfolios: List<String>, onSave: (TxnInput) -> Unit) {
    var tried by rememberSaveable { mutableStateOf(false) }
    fun v(k: String) = form[k].orEmpty()
    fun set(k: String): (String) -> Unit = { onChange(form + (k to it)) }
    val wrong = if (tried) tradeProblems(form) else emptyMap()
    val cur = currencyOf(v("symbol").ifBlank { "X" })
    val type = v("type")
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Segments(TYPES.map { it.first }, type, set("type"), Modifier.fillMaxWidth()) { k -> TYPES.first { it.first == k }.second }
        if (symbol == null || existing != null) ChoiceField(if (v("symbol").isEmpty()) "Ticker, like AAPL or SHOP.TO" else "Ticker", v("symbol"), symbols, { set("symbol")(it.uppercase().trim()) }, free = true, capital = KeyboardCapitalization.Characters, wrong = wrong["symbol"])
        if (existing != null && v("symbol") != existing.symbol && v("symbol").isNotBlank()) Text("Only this trade moves to ${v("symbol")}. To move every trade, use Change ticker.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        val numbers = KeyboardType.Decimal
        if (type == "split") WordField("Ratio (2 means 2-for-1)", v("quantity"), set("quantity"), keyboard = numbers, wrong = wrong["quantity"])
        else Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            if (type != "dividend") WordField("Shares", v("quantity"), set("quantity"), Modifier.weight(1f), keyboard = numbers, wrong = wrong["quantity"])
            WordField(if (type == "dividend") "Received ($cur)" else "Price each ($cur)", v("price"), set("price"), Modifier.weight(1f), keyboard = numbers, wrong = wrong["price"])
            if (type == "dividend") WordField("Tax withheld", v("fees"), set("fees"), Modifier.weight(1f), keyboard = numbers, wrong = wrong["fees"])
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            DayField("Date", v("date"), set("date"), Modifier.weight(1f))
            if (type == "buy" || type == "sell") WordField("Fees", v("fees"), set("fees"), Modifier.weight(1f), keyboard = numbers, wrong = wrong["fees"])
        }
        ChoiceField(if (v("account").isEmpty()) "Portfolio, like TFSA" else "Portfolio", v("account"), portfolios.filter { it != NO_PORTFOLIO }, set("account"), free = true, capital = KeyboardCapitalization.Words)
        WordField("Notes", v("notes"), set("notes"), capital = KeyboardCapitalization.Sentences, lines = 2)
        MainButton({ tried = true; tradeFrom(form)?.let(onSave) }, Modifier.fillMaxWidth().padding(top = 6.dp)) { Say(if (existing == null) "Save trade" else "Save changes") }
    }
}

/**
 * A company changed its ticker: move every trade from one ticker to another in one go, in all portfolios
 * or just one. [from] fixes the old ticker (on its own page); otherwise it's picked from those with trades.
 */
@Composable
fun ChangeTickerSheet(trades: List<Txn>, from: String?, onRename: (from: String, to: String, account: String?) -> Unit, onDismiss: () -> Unit) =
    Sheet(onDismiss, "Change ticker", "When a company's ticker changes, move its whole history in one go. Its watchlist entry, notes and alerts move too.") { ChangeTickerBody(trades, from, onRename) }

@Composable
internal fun ColumnScope.ChangeTickerBody(all: List<Txn>, from: String?, onRename: (from: String, to: String, account: String?) -> Unit) {
    val symbols = remember(all) { all.groupingBy { it.symbol }.eachCount().entries.sortedByDescending { it.value }.map { it.key } }
    var old by rememberSaveable { mutableStateOf(from ?: symbols.firstOrNull().orEmpty()) }
    var new by rememberSaveable { mutableStateOf("") }
    var scope by rememberSaveable { mutableStateOf<String?>(null) } // null = every portfolio
    val ofOld = all.filter { it.symbol == old }
    val portfolios = ofOld.map { it.account.trim() }.distinct().sortedBy { if (it == NO_PORTFOLIO) "\uFFFF" else it }
    val only = scope?.takeIf { it in portfolios }
    val count = ofOld.count { only == null || it.account.trim() == only }
    val valid = TICKER.matches(new) && new != old
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        ChoiceField("Old ticker", old, symbols, { old = it }, enabled = from == null, says = { s -> "$s · ${trades(all.count { it.symbol == s })}" })
        WordField(if (new.isEmpty()) "New ticker, like GOOGL or BN.TO" else "New ticker", new, { new = it.uppercase().trim() }, capital = KeyboardCapitalization.Characters,
            wrong = if (new.isEmpty() || valid) null else if (new == old) "That's already the ticker" else "That isn't a ticker")
        if (portfolios.size > 1) ChipLine(side = 0) {
            Chip(only == null, { scope = null }, "All portfolios")
            portfolios.forEach { p -> Chip(only == p, { scope = p }, portfolioLabel(p)) }
        }
        Text(when {
            old.isEmpty() -> "No trades yet."
            valid -> "${trades(count)} ${if (count == 1) "moves" else "move"} from $old to $new" + (only?.let { " in ${portfolioLabel(it)}" } ?: "") + "."
            else -> "${trades(count)} in $old" + (only?.let { ", ${portfolioLabel(it)}" } ?: "") + "."
        }, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        MainButton({ onRename(old, new, only) }, Modifier.fillMaxWidth(), enabled = valid && count > 0) { Say(if (count > 0 && valid) "Move ${trades(count)} to $new" else "Change ticker") }
    }
}

// ---- All trades -----------------------------------------------------------------------------------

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
@Composable
fun TradesScreen(ui: StocksUi, a: TradesActions, startRenaming: Boolean = false) {
    var renaming by rememberSaveable { mutableStateOf(startRenaming) }
    var query by rememberSaveable { mutableStateOf("") }
    var adding by rememberSaveable { mutableStateOf(false) }
    val open = rememberOpenTrade()
    val snackbar = remember { SnackbarHostState() }
    LaunchedEffect(ui.message) { ui.message?.let { snackbar.showSnackbar(it); a.onMessageShown() } }
    val q = query.trim()
    val list = ui.trades.filter { q.isEmpty() || it.symbol.contains(q, ignoreCase = true) || ui.names[it.symbol]?.contains(q, ignoreCase = true) == true }
    Frame(
        top = {
            FrameTop("Trades", line = AnnotatedString("${ui.trades.size} in ${ui.portfolio?.let { if (it == NO_PORTFOLIO) "no portfolio" else it } ?: "all portfolios"}"), onBack = a.onBack) {
                TopTool(Icons.Outlined.DriveFileRenameOutline, "Change ticker", { renaming = true }, enabled = ui.allTrades.isNotEmpty())
                TopTool(Icons.Outlined.FileUpload, "Import trades from a file", a.onPickFile)
            }
        },
        floating = { AddButton(Icons.Outlined.Add, "Record a trade", { adding = true }) },
        snackbar = snackbar,
    ) { bottom ->
        Column(Modifier.fillMaxSize()) {
            Box(Modifier.fillMaxWidth().height(2.dp)) { if (ui.busy) LinearProgressIndicator(Modifier.fillMaxWidth().height(2.dp)) }
            if (ui.trades.isNotEmpty() || q.isNotEmpty()) SearchField(query, { query = it }, "Find a stock", Modifier.padding(start = 16.dp, end = 16.dp, top = 10.dp))
            PortfolioChips(ui.portfolios, ui.portfolio, a.onPortfolio, Modifier.padding(top = 8.dp, bottom = 2.dp))
            LazyColumn(Modifier.weight(1f).fillMaxWidth(), contentPadding = PaddingValues(bottom = bottom + 84.dp)) {
                if (list.isEmpty()) item(key = "empty") {
                    if (q.isNotEmpty()) EmptyState(Icons.Outlined.SearchOff, "Nothing found", "No trade matches “$q”.")
                    else Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
                        EmptyState(Icons.Outlined.SwapVert, "No trades here yet", "Record one, or import a history exported from another app as a CSV file.")
                        LineButton(a.onPickFile, Modifier.offset(y = (-24).dp)) { Say("Import a file", Icons.Outlined.FileUpload) }
                    }
                }
                list.groupBy { it.date.take(4) }.forEach { (year, ofYear) ->
                    item(key = "y$year") { SectionLabel(year, Modifier.animateItem(), count = ofYear.size) }
                    items(ofYear, key = { it.id }) { t -> Box(Modifier.animateItem()) { TradeRow(t, showSymbol = true) { open.show(t.id) } } }
                }
            }
        }
    }
    TradeSheets(open, ui.allTrades, ui.quotes, ui.names, tickers(ui), ui.portfolios, a.onEdit, a.onDelete, a.onOpenStock)
    if (adding) TradeEditor(null, null, tickers(ui), ui.portfolios, ui.portfolio?.takeIf { it != NO_PORTFOLIO }, open.drafts, { adding = false }) { a.onAdd(it); adding = false }
    if (renaming) ChangeTickerSheet(ui.allTrades, null, onRename = { f, to, acc -> a.onRename(f, to, acc); renaming = false }, onDismiss = { renaming = false })
    ui.importing?.let { r -> ImportSheet(r, ui.busy, a.onConfirmImport, a.onCancelImport) }
}

/** Tickers to offer: the watchlist and every ticker with trades. */
fun tickers(ui: StocksUi) = (ui.watchlist.map { it.symbol } + ui.allTrades.map { it.symbol }).distinct()

/** What a file would add, per portfolio, and the rows it can't use. Nothing is saved until Import. */
@Composable
fun ImportSheet(r: ImportResult, busy: Boolean, onConfirm: () -> Unit, onCancel: () -> Unit) = Sheet(onCancel, "Import trades") { ImportBody(r, busy, onConfirm, onCancel) }

@Composable
internal fun ColumnScope.ImportBody(r: ImportResult, busy: Boolean, onConfirm: () -> Unit, onCancel: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Text(when {
        r.toAdd == 0 && r.alreadyImported > 0 -> "Everything in this file is already in your portfolio."
        r.toAdd == 0 -> "Nothing in this file can be imported."
        else -> "${trades(r.toAdd)} to add" + (if (r.alreadyImported > 0) ", ${r.alreadyImported} already imported" else "") + "."
    }, style = MaterialTheme.typography.bodyLarge)
    Column(Modifier.padding(top = 6.dp)) { r.portfolios.entries.forEachIndexed { i, (p, count) -> if (i > 0) Line(); Fact(portfolioLabel(p), trades(count), right = true) } }
    val bySymbol = r.trades.groupBy { it.symbol }
    if (bySymbol.isNotEmpty()) Text(bySymbol.entries.joinToString(" · ") { (s, l) -> "$s ${l.size}" }, style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant, modifier = Modifier.padding(top = 6.dp))
    if (r.problems.isNotEmpty()) {
        Text("Left out", style = MaterialTheme.typography.titleSmall, modifier = Modifier.padding(top = 14.dp))
        r.problems.forEach { Text(it, style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant, modifier = Modifier.padding(top = 4.dp)) }
    }
    Text("Sell All rows become every share held in that portfolio on that day. Importing the same file again adds nothing twice.", style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant, modifier = Modifier.padding(top = 14.dp))
    Box(Modifier.fillMaxWidth().padding(top = 10.dp).height(2.dp)) { if (busy) LinearProgressIndicator(Modifier.fillMaxWidth().height(2.dp)) }
    Row(Modifier.fillMaxWidth().padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        LineButton(onCancel, Modifier.weight(1f)) { Say("Cancel") }
        MainButton(onConfirm, Modifier.weight(1f), enabled = r.toAdd > 0 && !busy) { Say(if (r.toAdd > 0) "Import ${r.toAdd}" else "Import") }
    }
}
