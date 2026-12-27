package org.ananthan.notes.ui.stocks

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material.icons.automirrored.outlined.ShowChart
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.DriveFileRenameOutline
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.NotificationsActive
import androidx.compose.material.icons.outlined.NotificationsNone
import androidx.compose.material.icons.outlined.SwapVert
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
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
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import org.ananthan.notes.stocks.Position
import org.ananthan.notes.stocks.Rating
import org.ananthan.notes.stocks.StockAlert
import org.ananthan.notes.stocks.StockDetail
import org.ananthan.notes.stocks.TxnInput
import org.ananthan.notes.stocks.currencyOf
import org.ananthan.notes.stocks.money
import org.ananthan.notes.stocks.num
import org.ananthan.notes.stocks.pct
import org.ananthan.notes.stocks.position
import org.ananthan.notes.ui.common.Chip
import org.ananthan.notes.ui.common.ChipLine
import org.ananthan.notes.ui.common.EmptyState
import org.ananthan.notes.ui.common.Frame
import org.ananthan.notes.ui.common.FrameTop
import org.ananthan.notes.ui.common.LineButton
import org.ananthan.notes.ui.common.ListRow
import org.ananthan.notes.ui.common.MainButton
import org.ananthan.notes.ui.common.Menu
import org.ananthan.notes.ui.common.MenuRow
import org.ananthan.notes.ui.common.RowBones
import org.ananthan.notes.ui.common.Say
import org.ananthan.notes.ui.common.SectionLabel
import org.ananthan.notes.ui.common.Segments
import org.ananthan.notes.ui.common.Sheet
import org.ananthan.notes.ui.common.StatusStrip
import org.ananthan.notes.ui.common.TopTool
import org.ananthan.notes.ui.common.WordField
import org.ananthan.notes.ui.common.dayText
import org.ananthan.notes.ui.theme.figures
import org.ananthan.notes.ui.theme.tones

data class StockDetailActions(
    val onBack: () -> Unit = {},
    val onRange: (String) -> Unit = {},
    val onAddTrade: (TxnInput) -> Unit = {},
    val onEditTrade: (String, TxnInput) -> Unit = { _, _ -> },
    val onDeleteTrade: (String) -> Unit = {},
    val onAddAlert: (String, Double) -> Unit = { _, _ -> },
    val onDeleteAlert: (String) -> Unit = {},
    val onFollow: () -> Unit = {},
    val onUnfollow: (withTrades: Boolean) -> Unit = {},
    val onMessageShown: () -> Unit = {},
    val onRename: (to: String, account: String?) -> Unit = { _, _ -> },
    /** Another company, from "Similar". */
    val onOpenStock: (String) -> Unit = {},
)

@Composable
fun StockDetailScreen(ui: StockDetailUi, actions: StockDetailActions, portfolios: List<String> = emptyList()) {
    val d = ui.detail
    val cur = d?.currency ?: currencyOf(ui.symbol)
    var trading by rememberSaveable { mutableStateOf(false) }
    var alerting by rememberSaveable { mutableStateOf(false) }
    var renaming by rememberSaveable { mutableStateOf(false) }
    var menu by remember { mutableStateOf(false) }
    var confirmUnfollow by remember { mutableStateOf(false) }
    val open = rememberOpenTrade()
    val snackbar = remember { SnackbarHostState() }
    LaunchedEffect(ui.message) { ui.message?.let { snackbar.showSnackbar(it); actions.onMessageShown() } }

    Frame(
        top = {
            FrameTop(ui.symbol, line = d?.profile?.name?.let { AnnotatedString(it) }, onBack = actions.onBack) {
                if (d != null && !d.following) TextButton(actions.onFollow) { Text("Follow") }
                Box {
                    TopTool(Icons.Outlined.MoreVert, "More", { menu = true })
                    Menu(menu, { menu = false }) {
                        MenuRow("Record a trade", Icons.Outlined.SwapVert) { menu = false; trading = true }
                        MenuRow("Add a price alert", Icons.Outlined.NotificationsNone) { menu = false; alerting = true }
                        if (!d?.transactions.isNullOrEmpty()) MenuRow("Change ticker", Icons.Outlined.DriveFileRenameOutline) { menu = false; renaming = true }
                        if (d?.following == true) MenuRow("Stop following", Icons.Outlined.VisibilityOff, danger = true) { menu = false; confirmUnfollow = true }
                    }
                }
            }
        },
        snackbar = snackbar,
    ) { bottom ->
        Column {
            Box(Modifier.fillMaxWidth().height(2.dp)) { if (ui.busy) LinearProgressIndicator(Modifier.fillMaxWidth().height(2.dp)) }
            LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(top = 8.dp, bottom = bottom + 24.dp)) {
                if (ui.noAccess) item { EmptyState(Icons.Outlined.Lock, "Stocks isn't turned on", "Turn it on for your account on the website, then open this again.") }
                else if (d == null) item { if (ui.loading || ui.busy) RowBones(8) else EmptyState(Icons.AutoMirrored.Outlined.ShowChart, "Couldn't load ${ui.symbol}", "Go back and open it again in a moment.") }
                if (d == null) return@LazyColumn
                item { Price(ui, d, cur, actions.onRange) }
                item { SectionLabel("Your position", action = "Record a trade", onAction = { trading = true }) }
                item { PositionFigures(ui.position, d.transactions.isNotEmpty(), cur) }
                if (d.transactions.isNotEmpty()) item { SectionLabel("Trades", count = d.transactions.size) }
                items(d.transactions.sortedByDescending { it.date }, key = { it.id }) { t -> Box(Modifier.animateItem()) { TradeRow(t, showSymbol = false) { open.show(t.id) } } }
                item { SectionLabel("Price alerts", count = d.alerts.size.takeIf { it > 0 }, action = "Add", onAction = { alerting = true }) }
                if (d.alerts.isEmpty()) item { Quiet("Get told when ${ui.symbol} goes above or below a price.") }
                items(d.alerts, key = { "alert-${it.id}" }) { a -> AlertLine(a, cur, Modifier.animateItem()) { actions.onDeleteAlert(a.id) } }
                item { SectionLabel("Key figures") }
                item { KeyFigures(d, cur) }
                d.recommendations.firstOrNull()?.takeIf { it.total > 0 }?.let { r ->
                    item { SectionLabel("What analysts say", count = r.total) }
                    item { Ratings(r) }
                }
                item { SectionLabel("Fundamentals") }
                item { Column(Modifier.padding(horizontal = 16.dp)) { Fundamentals(d.fundNumbers(), d.financials, d.target, d.quote?.c, cur, d.fundCurrency ?: cur) } }
                item { SectionLabel("About") }
                item { About(d, actions.onOpenStock) }
            }
        }
    }

    if (d != null) TradeSheets(open, d.transactions, d.quote?.let { mapOf(ui.symbol to it) }.orEmpty(), d.profile.name?.let { mapOf(ui.symbol to it) }.orEmpty(), emptyList(), portfolios, actions.onEditTrade, actions.onDeleteTrade)
    if (trading) TradeEditor(null, ui.symbol, emptyList(), portfolios, null, open.drafts, { trading = false }) { actions.onAddTrade(it); trading = false }
    if (renaming && d != null) ChangeTickerSheet(d.transactions, ui.symbol, onRename = { _, to, acc -> actions.onRename(to, acc); renaming = false }, onDismiss = { renaming = false })
    if (alerting) Sheet({ alerting = false }, "Price alert for ${ui.symbol}", d?.quote?.c?.let { "Now ${money(it, currency = cur)}. Checked at every price update." }) {
        AlertBodyForm(cur) { dir, price -> actions.onAddAlert(dir, price); alerting = false }
    }
    if (confirmUnfollow) StopFollowing(ui.symbol, d?.transactions.isNullOrEmpty(), onStop = { withTrades -> actions.onUnfollow(withTrades); confirmUnfollow = false }, onKeep = { confirmUnfollow = false })
}

@Composable
private fun Quiet(text: String) = Text(text, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp))

@Composable
private fun Price(ui: StockDetailUi, d: StockDetail, cur: String, onRange: (String) -> Unit) {
    val q = d.quote
    if (ui.offline) StatusStrip(Icons.Outlined.CloudOff, "Offline — showing the last prices seen")
    Column(Modifier.padding(start = 16.dp, end = 16.dp, top = 4.dp)) {
        Text(q?.let { money(it.c, currency = cur) } ?: "No price yet", style = MaterialTheme.typography.displaySmall.figures)
        ChangeText(q?.d, q?.dp, cur)
        LineChart(ui.chart, cur, Modifier.padding(top = 14.dp), height = 170.dp)
        RangeChips(ui.range, onRange, Modifier.padding(top = 4.dp))
    }
}

@Composable
private fun PositionFigures(p: Position?, traded: Boolean, cur: String) {
    if (p == null || (p.shares == 0.0 && !traded)) { Quiet("No trades yet. Record a buy to track this position."); return }
    fun m(v: Double, sign: Boolean = false) = money(v, sign = sign, currency = cur)
    StatGrid(listOf(
        Triple("Shares", num(p.shares, 6), null),
        Triple("Market value", m(p.value), null),
        Triple("Average cost", m(p.avgCost), null),
        Triple("Today", m(p.dayChange, true), gainColor(p.dayChange)),
        Triple("Gain on what you hold", "${m(p.gain, true)} (${pct(p.gainPct)})", gainColor(p.gain)),
        Triple("Gain on what you sold", m(p.realized, true), gainColor(p.realized)),
        Triple("Dividends", m(p.dividends), null),
        Triple("In total", m(p.totalReturn, true), gainColor(p.totalReturn)),
    ), Modifier.padding(horizontal = 16.dp))
}

@Composable
private fun KeyFigures(d: StockDetail, cur: String) {
    val q = d.quote
    val m = d::metric
    fun range(lo: Double?, hi: Double?) = if (lo != null && hi != null) "${money(lo, currency = cur)} – ${money(hi, currency = cur)}" else "—"
    StatGrid(listOf(
        Triple("Open", q?.let { money(it.o, currency = cur) } ?: "—", null),
        Triple("Previous close", q?.let { money(it.pc, currency = cur) } ?: "—", null),
        Triple("Today's range", range(q?.l, q?.h), null),
        Triple("52-week range", range(m("52WeekLow"), m("52WeekHigh")), null),
        Triple("Market cap", d.profile.marketCap?.let { money(it * 1e6, compact = true, currency = cur) } ?: "—", null),
        Triple("P/E (12 months)", m("peTTM")?.let { num(it) } ?: "—", null),
        Triple("EPS (12 months)", m("epsTTM")?.let { money(it, currency = cur) } ?: "—", null),
        Triple("Beta", m("beta")?.let { num(it) } ?: "—", null),
        Triple("Dividend yield", m("dividendYieldIndicatedAnnual")?.let { "${num(it)}%" } ?: "—", null),
        Triple("Year to date", pct(m("yearToDatePriceReturnDaily")), gainColor(m("yearToDatePriceReturnDaily"))),
    ), Modifier.padding(horizontal = 16.dp))
}

@Composable
private fun AlertLine(a: StockAlert, cur: String, modifier: Modifier, onDelete: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val rang = a.triggeredAt != null
    ListRow("${a.direction.replaceFirstChar { it.uppercase() }} ${money(a.price, currency = cur)}", modifier, line = if (rang) "Went off at ${a.triggeredPrice?.let { money(it, currency = cur) } ?: "—"}" else "Waiting",
        lineColor = if (rang) c.primary else c.onSurfaceVariant, height = 52.dp,
        lead = { Icon(if (rang) Icons.Outlined.NotificationsActive else Icons.Outlined.NotificationsNone, null, Modifier.size(21.dp), tint = if (rang) c.primary else c.onSurfaceVariant) },
        end = { IconButton(onDelete, Modifier.offset(x = 10.dp).size(44.dp)) { Icon(Icons.Outlined.DeleteOutline, "Delete this alert", Modifier.size(20.dp), tint = c.outline) } })
}

/** One bar from strong buy to strong sell, and how many said what. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Ratings(r: Rating) {
    val c = MaterialTheme.colorScheme
    val page = c.surface
    val good = MaterialTheme.tones.up; val bad = c.error
    val parts = listOf(Triple("Strong buy", r.strongBuy, good), Triple("Buy", r.buy, good.copy(alpha = 0.5f).compositeOver(page)), Triple("Hold", r.hold, c.outline.copy(alpha = 0.45f).compositeOver(page)),
        Triple("Sell", r.sell, bad.copy(alpha = 0.5f).compositeOver(page)), Triple("Strong sell", r.strongSell, bad))
    Column(Modifier.padding(start = 16.dp, end = 16.dp, top = 6.dp)) {
        Row(Modifier.fillMaxWidth().height(10.dp).clip(RoundedCornerShape(4.dp)).clearAndSetSemantics {}, horizontalArrangement = Arrangement.spacedBy(2.dp)) {
            parts.forEach { (_, n, ink) -> if (n > 0) Box(Modifier.weight(n.toFloat()).fillMaxHeight().background(ink)) }
        }
        FlowRow(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            parts.forEach { (label, n, ink) ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(9.dp).clip(RoundedCornerShape(3.dp)).background(ink))
                    Text("$label ", style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant, modifier = Modifier.padding(start = 6.dp))
                    Text("$n", style = MaterialTheme.typography.labelLarge.figures)
                }
            }
        }
        if (r.period.isNotBlank()) Text("As of ${dayText(r.period)}", style = MaterialTheme.typography.labelMedium, color = c.outline, modifier = Modifier.padding(top = 6.dp))
    }
}

@Composable
private fun About(d: StockDetail, onOpenStock: (String) -> Unit) {
    val uri = LocalUriHandler.current
    Column {
        StatGrid(listOf(
            Triple("Exchange", d.profile.exchange ?: "—", null),
            Triple("Industry", d.profile.industry ?: "—", null),
            Triple("Country", d.profile.country ?: "—", null),
            Triple("Listed", d.profile.ipo?.take(4) ?: "—", null),
        ), Modifier.padding(horizontal = 16.dp))
        val peers = d.peers.filter { it != d.symbol }.take(6)
        if (peers.isNotEmpty()) {
            Text("Similar companies", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(start = 16.dp, top = 8.dp, bottom = 6.dp))
            ChipLine { peers.forEach { p -> Chip(false, { onOpenStock(p) }, p) } }
        }
        d.profile.weburl?.takeIf { it.startsWith("https://") || it.startsWith("http://") }?.let { url ->
            LineButton({ uri.openUri(url) }, Modifier.padding(start = 16.dp, top = 14.dp)) { Say("Company website", Icons.AutoMirrored.Outlined.OpenInNew) }
        }
    }
}

@Composable
internal fun ColumnScope.AlertBodyForm(cur: String, onSave: (String, Double) -> Unit) {
    var dir by rememberSaveable { mutableStateOf("above") }
    var price by rememberSaveable { mutableStateOf("") }
    val p = typedNumber(price)?.takeIf { it > 0 }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Segments(listOf("above", "below"), dir, { dir = it }, Modifier.fillMaxWidth()) { if (it == "above") "Goes above" else "Goes below" }
        WordField("Price ($cur)", price, { price = it }, keyboard = KeyboardType.Decimal)
        MainButton({ if (p != null) onSave(dir, p) }, Modifier.fillMaxWidth(), enabled = p != null) { Say("Add alert") }
    }
}

@Composable
private fun StopFollowing(symbol: String, noTrades: Boolean, onStop: (withTrades: Boolean) -> Unit, onKeep: () -> Unit) {
    AlertDialog(onDismissRequest = onKeep, title = { Text("Stop following $symbol?") },
        text = { Text(if (noTrades) "It leaves your watchlist." else "Keep its trades, so your portfolio history stays right, or delete them too.") },
        confirmButton = { TextButton({ onStop(false) }) { Text(if (noTrades) "Stop following" else "Keep trades") } },
        dismissButton = {
            if (noTrades) TextButton(onKeep) { Text("Cancel") }
            else TextButton({ onStop(true) }, colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error)) { Text("Delete trades too") }
        })
}
