package org.ananthan.notes.ui.stocks

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ShowChart
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.NotificationsActive
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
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
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.layout.layout
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.unit.dp
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import org.ananthan.notes.stocks.NO_PORTFOLIO
import org.ananthan.notes.stocks.SearchResult
import org.ananthan.notes.stocks.TxnInput
import org.ananthan.notes.stocks.currencyOf
import org.ananthan.notes.stocks.money
import org.ananthan.notes.stocks.pct
import org.ananthan.notes.ui.common.AddButton
import org.ananthan.notes.ui.common.ButtonShape
import org.ananthan.notes.ui.common.EmptyState
import org.ananthan.notes.ui.common.Frame
import org.ananthan.notes.ui.common.FrameTop
import org.ananthan.notes.ui.common.Line
import org.ananthan.notes.ui.common.RowBones
import org.ananthan.notes.ui.common.SearchField
import org.ananthan.notes.ui.common.SectionLabel
import org.ananthan.notes.ui.common.Segments
import org.ananthan.notes.ui.common.Sheet
import org.ananthan.notes.ui.common.StatusStrip
import org.ananthan.notes.ui.common.TopTool
import org.ananthan.notes.ui.theme.figures

data class StocksActions(
    val onRefresh: () -> Unit = {},
    val onUpdatePrices: () -> Unit = {},
    val onDisplay: (String) -> Unit = {},
    val onRange: (String) -> Unit = {},
    val onDismissAlert: (String, String) -> Unit = { _, _ -> },
    val onOpen: (String) -> Unit = {},
    val onSearch: (String) -> Unit = {},
    val onAdd: (SearchResult) -> Unit = {},
    val onMessageShown: () -> Unit = {},
    val onPortfolio: (String?) -> Unit = {},
    val onChart: (String) -> Unit = {},
    val onAllTrades: () -> Unit = {},
    val onEditTrade: (String, TxnInput) -> Unit = { _, _ -> },
    val onDeleteTrade: (String) -> Unit = {},
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun StocksScreen(ui: StocksUi, actions: StocksActions) {
    var adding by rememberSaveable { mutableStateOf(false) }
    val open = rememberOpenTrade()
    val snackbar = remember { SnackbarHostState() }
    LaunchedEffect(ui.message) { ui.message?.let { snackbar.showSnackbar(it); actions.onMessageShown() } }

    Frame(
        top = {
            FrameTop("Stocks", line = AnnotatedString(marketLine(ui))) {
                if (ui.status == StocksStatus.Ready) {
                    if (ui.refreshing) Box(Modifier.size(44.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(Modifier.size(20.dp).semantics { contentDescription = "Updating prices" }, strokeWidth = 2.dp) }
                    else TopTool(Icons.Outlined.Refresh, "Update prices now", actions.onUpdatePrices)
                }
            }
        },
        floating = { if (ui.status == StocksStatus.Ready) AddButton(Icons.Outlined.Add, "Add a stock", { adding = true }) },
        snackbar = snackbar,
    ) { bottom ->
        PullToRefreshBox(isRefreshing = ui.refreshing, onRefresh = actions.onRefresh) {
            LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(top = 8.dp, bottom = bottom + 84.dp)) {
                if (ui.offline) item(key = "offline") { StatusStrip(Icons.Outlined.CloudOff, "Offline — showing the last prices seen") }
                when (ui.status) {
                    StocksStatus.Loading -> item(key = "bones") { RowBones(8) }
                    StocksStatus.NoAccess -> item(key = "none") {
                        EmptyState(Icons.Outlined.Lock, "Stocks isn't turned on", "Your account doesn't have the Stocks feature. Turn it on for your account on the website, then pull down to refresh.")
                    }
                    StocksStatus.Failed -> item(key = "failed") { EmptyState(Icons.AutoMirrored.Outlined.ShowChart, "Couldn't load your stocks", "Pull down to try again.") }
                    StocksStatus.Ready -> {
                        items(ui.alerts, key = { "a-${it.symbol}-${it.alert.id}" }) { a -> AlertRow(a, ui, actions, Modifier.animateItem()) }
                        item(key = "portfolios") { PortfolioChips(ui.portfolios, ui.portfolio, actions.onPortfolio, Modifier.padding(vertical = 4.dp)) }
                        item(key = "worth") { Portfolio(ui, actions) }
                        if (ui.holdings.isNotEmpty()) {
                            item(key = "holdings") { SectionLabel("Holdings", count = ui.holdings.size) }
                            items(ui.holdings, key = { "h-${it.symbol}" }) { r ->
                                StockLine(r.symbol, r.name, { actions.onOpen(r.symbol) }) {
                                    Amount(money(r.position.value, currency = ui.display))
                                    ChangeText(r.position.gain, r.position.gainPct.takeIf { r.position.cost > 0 }, ui.display)
                                }
                            }
                        }
                        item(key = "trades") { SectionLabel("Recent trades", action = if (ui.trades.isEmpty()) "Add or import" else "All ${ui.trades.size}", onAction = actions.onAllTrades) }
                        if (ui.trades.isEmpty()) item(key = "no-trades") {
                            Text("Record buys and sells to see your gains, or import a history from another app.", style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp))
                        }
                        items(ui.trades.take(4), key = { "t-${it.id}" }) { t -> TradeRow(t, showSymbol = true) { open.show(t.id) } }
                        item(key = "watchlist") { SectionLabel("Watchlist", count = ui.watchlist.size.takeIf { it > 0 }, action = "Add", onAction = { adding = true }) }
                        if (ui.watchlist.isEmpty()) item(key = "no-stocks") { EmptyState(Icons.AutoMirrored.Outlined.ShowChart, "Nothing on your watchlist", "Add a company to follow its price here.") }
                        items(ui.watchlist, key = { "w-${it.symbol}" }) { r ->
                            StockLine(r.symbol, r.name, { actions.onOpen(r.symbol) }, middle = { Sparkline(r.trend, Modifier.padding(start = 12.dp).width(52.dp).height(24.dp)) }) {
                                Amount(r.quote?.let { money(it.c, currency = r.currency) } ?: "—")
                                Text(pct(r.quote?.dp), style = MaterialTheme.typography.labelMedium.figures, color = gainColor(r.quote?.dp))
                            }
                        }
                    }
                }
            }
        }
    }
    if (adding) AddStockSheet(ui, actions, onDismiss = { adding = false; actions.onSearch("") })
    TradeSheets(open, ui.allTrades, ui.quotes, ui.names, tickers(ui), ui.portfolios, actions.onEditTrade, actions.onDeleteTrade)
}

/** "Market open · prices from 22 Dec, 3:00 PM" */
private fun marketLine(ui: StocksUi): String {
    val at = ui.updatedAt?.let { runCatching { Instant.parse(it).atZone(ZoneId.systemDefault()) }.getOrNull() }
    val time = at?.format(DateTimeFormatter.ofPattern(if (at.toLocalDate() == LocalDate.now()) "h:mm a" else "d MMM, h:mm a"))
    return listOfNotNull(when (ui.marketOpen) { true -> "Market open"; false -> "Market closed"; null -> null }, time?.let { "prices from $it" })
        .joinToString(" · ").replaceFirstChar { it.uppercase() }
}

/** A price alert that went off; it stays until you put it away. */
@Composable
private fun AlertRow(a: TriggeredAlert, ui: StocksUi, actions: StocksActions, modifier: Modifier) {
    val c = MaterialTheme.colorScheme
    val cur = ui.watchlist.firstOrNull { it.symbol == a.symbol }?.currency ?: currencyOf(a.symbol)
    Row(modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp).clip(ButtonShape).background(c.primaryContainer).clickable { actions.onOpen(a.symbol) }.padding(start = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(Icons.Outlined.NotificationsActive, null, Modifier.size(19.dp), tint = c.onPrimaryContainer)
        Text("${a.symbol} went ${a.alert.direction} ${money(a.alert.price, currency = cur)}" + (a.alert.triggeredPrice?.let { ", to ${money(it, currency = cur)}" } ?: ""),
            style = MaterialTheme.typography.labelLarge, color = c.onPrimaryContainer, modifier = Modifier.weight(1f).padding(start = 10.dp, top = 8.dp, bottom = 8.dp))
        IconButton({ actions.onDismissAlert(a.symbol, a.alert.id) }, Modifier.size(44.dp)) { Icon(Icons.Outlined.Close, "Dismiss the alert", Modifier.size(18.dp), tint = c.onPrimaryContainer) }
    }
}

/** What it is all worth, how that changed, and the chart. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Portfolio(ui: StocksUi, actions: StocksActions) {
    val t = ui.totals ?: return
    if (ui.holdings.isEmpty() && t.realized == 0.0 && t.dividends == 0.0) return
    val quiet = MaterialTheme.typography.labelMedium.copy(color = MaterialTheme.colorScheme.onSurfaceVariant)
    Column(Modifier.padding(start = 16.dp, end = 16.dp, top = 6.dp)) {
        Row {
            Column(Modifier.weight(1f)) {
                Text(when (ui.portfolio) { null -> "Portfolio value"; NO_PORTFOLIO -> "Value outside a portfolio"; else -> "${ui.portfolio} value" }, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text(money(t.value, currency = ui.display), style = MaterialTheme.typography.displaySmall.figures)
            }
            CurrencySwitch(ui.display, actions.onDisplay)
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
            ChangeText(t.dayChange, t.dayChangePct, ui.display)
            Text("today", style = quiet)
        }
        FlowRow(Modifier.padding(top = 2.dp), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
            Text(money(t.totalReturn, sign = true, currency = ui.display), style = MaterialTheme.typography.labelMedium.figures, color = gainColor(t.totalReturn))
            Text("in total: held, sold and dividends", style = quiet)
        }
        Segments(listOf("gain", "value"), ui.chart, actions.onChart, Modifier.fillMaxWidth().padding(top = 14.dp, bottom = 12.dp), small = true) { if (it == "gain") "Gain or loss" else "Value" }
        if (ui.chart == "gain") GainChart(ui.history.map { it.date to it.gain }, ui.display, height = 160.dp)
        else LineChart(ui.history.map { it.date to it.value }, ui.display, second = ui.history.map { it.cost }, secondLabel = "invested", height = 160.dp)
        RangeChips(ui.range, actions.onRange, Modifier.padding(top = 4.dp, bottom = 6.dp))
        Line()
        StatGrid(listOf(
            Triple("Gain on what you hold", "${money(t.gain, sign = true, currency = ui.display)} (${pct(t.gainPct)})", gainColor(t.gain)),
            Triple("Invested", money(t.cost, currency = ui.display), null),
            Triple("Gain on what you sold", money(t.realized, sign = true, currency = ui.display), gainColor(t.realized)),
            Triple("Dividends", money(t.dividends, currency = ui.display), null),
        ))
        Line()
        if (ui.usdcad != null) Text("US\$1 = C\$${"%.4f".format(ui.usdcad)}", style = MaterialTheme.typography.labelMedium.figures, color = MaterialTheme.colorScheme.outline, modifier = Modifier.padding(top = 8.dp))
    }
}

/** Find a company and follow it; one you follow already opens. */
@Composable
private fun AddStockSheet(ui: StocksUi, actions: StocksActions, onDismiss: () -> Unit) =
    Sheet(onDismiss, "Add a stock", "US and Canadian listings, by ticker or company name.") { AddStockBody(ui, actions, onDismiss) }

@Composable
internal fun ColumnScope.AddStockBody(ui: StocksUi, actions: StocksActions, onDone: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { focus.requestFocus() } }
    SearchField(ui.query, actions.onSearch, "Apple, SHOP.TO…", Modifier.focusRequester(focus))
    Box(Modifier.fillMaxWidth().padding(top = 6.dp).height(2.dp)) { if (ui.searching) LinearProgressIndicator(Modifier.fillMaxWidth().height(2.dp)) }
    val following = ui.watchlist.map { it.symbol }.toSet()
    // The rows bring their own room at the sides
    Column(Modifier.layout { m, box -> val side = 20.dp.roundToPx(); val p = m.measure(box.copy(minWidth = box.maxWidth + 2 * side, maxWidth = box.maxWidth + 2 * side)); layout(box.maxWidth, p.height) { p.place(-side, 0) } }) {
        ui.results.take(12).forEach { r ->
            val mine = r.symbol in following
            StockLine(r.symbol, r.name.ifBlank { null } ?: r.exchange, { if (mine) actions.onOpen(r.symbol) else actions.onAdd(r); onDone() }) {
                if (mine) Text("Following", style = MaterialTheme.typography.labelMedium, color = c.onSurfaceVariant)
                else Icon(Icons.Outlined.Add, "Add ${r.symbol}", Modifier.size(22.dp), tint = c.primary)
            }
        }
    }
    if (ui.results.isEmpty() && ui.query.isNotBlank() && !ui.searching) Text("Nothing found for “${ui.query.trim()}”.", style = MaterialTheme.typography.bodyMedium, color = c.onSurfaceVariant, modifier = Modifier.padding(vertical = 8.dp))
}
