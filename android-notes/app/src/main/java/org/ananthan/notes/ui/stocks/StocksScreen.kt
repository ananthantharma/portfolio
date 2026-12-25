package org.ananthan.notes.ui.stocks

import androidx.compose.foundation.BorderStroke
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.NotificationsActive
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.ShowChart
import androidx.compose.material.icons.rounded.CloudOff
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import org.ananthan.notes.stocks.SearchResult
import org.ananthan.notes.stocks.money
import org.ananthan.notes.stocks.pct
import org.ananthan.notes.ui.common.EmptyState
import org.ananthan.notes.ui.common.GroupHeader
import org.ananthan.notes.ui.common.RowGroup
import org.ananthan.notes.ui.common.StatusChip
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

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
    val onEditTrade: (String, org.ananthan.notes.stocks.TxnInput) -> Unit = { _, _ -> },
    val onDeleteTrade: (String) -> Unit = {},
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun StocksScreen(ui: StocksUi, actions: StocksActions) {
    var adding by rememberSaveable { mutableStateOf(false) }
    var showingTrade by rememberSaveable { mutableStateOf<String?>(null) }
    var editingTrade by rememberSaveable { mutableStateOf<String?>(null) }
    var deletingTrade by remember { mutableStateOf<org.ananthan.notes.stocks.Txn?>(null) }
    val snack = remember { SnackbarHostState() }
    LaunchedEffect(ui.message) { ui.message?.let { snack.showSnackbar(it); actions.onMessageShown() } }

    Scaffold(
        snackbarHost = { SnackbarHost(snack) },
        floatingActionButton = {
            if (ui.status == StocksStatus.Ready) ExtendedFloatingActionButton(onClick = { adding = true }, shape = RoundedCornerShape(50),
                containerColor = MaterialTheme.colorScheme.primary, contentColor = MaterialTheme.colorScheme.onPrimary,
                icon = { Icon(Icons.Outlined.Add, null) }, text = { Text("Add stock") })
        },
    ) { padding ->
        PullToRefreshBox(isRefreshing = ui.refreshing, onRefresh = actions.onRefresh, modifier = Modifier.padding(padding)) {
            LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(start = 20.dp, end = 20.dp, bottom = 110.dp)) {
                item { Header(ui, actions.onUpdatePrices) }
                if (ui.offline) item { Box(Modifier.padding(top = 10.dp)) { StatusChip(Icons.Rounded.CloudOff, "Offline — showing the last prices seen") } }
                when (ui.status) {
                    StocksStatus.Loading -> item { LinearProgressIndicator(Modifier.fillMaxWidth().padding(top = 40.dp)) }
                    StocksStatus.NoAccess -> item {
                        EmptyState(Icons.Outlined.Lock, "Stocks isn't turned on", "Your account doesn't have the Stocks feature. Turn it on for your account on the website, then pull down to refresh.")
                    }
                    StocksStatus.Failed -> item {
                        EmptyState(Icons.Outlined.ShowChart, "Couldn't load your stocks", "Pull down to try again.")
                    }
                    StocksStatus.Ready -> {
                        items(ui.alerts, key = { "a-${it.symbol}-${it.alert.id}" }) { a -> AlertCard(a, ui, actions) }
                        item { PortfolioChips(ui.portfolios, ui.portfolio, actions.onPortfolio, Modifier.padding(top = 12.dp)) }
                        item { Portfolio(ui, actions) }
                        if (ui.holdings.isNotEmpty()) {
                            item { GroupHeader("Holdings") }
                            item {
                                RowGroup(ui.holdings) { r ->
                                    StockLine(r.symbol, r.name, { actions.onOpen(r.symbol) }) {
                                        Text(money(r.position.value, currency = ui.display), style = MaterialTheme.typography.titleSmall)
                                        ChangeText(r.position.gain, r.position.gainPct.takeIf { r.position.cost > 0 }, ui.display)
                                    }
                                }
                            }
                        }
                        item { GroupHeader("Recent trades", action = if (ui.trades.isEmpty()) "Add or import" else "All ${ui.trades.size}", onAction = actions.onAllTrades) }
                        if (ui.trades.isEmpty()) item {
                            Text("Record buys and sells to see your gains, or import a history from another app.", style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant)
                        } else item {
                            Surface(shape = RoundedCornerShape(18.dp), color = MaterialTheme.colorScheme.surfaceContainerLowest, modifier = Modifier.fillMaxWidth()) {
                                Column(Modifier.padding(horizontal = 10.dp, vertical = 4.dp)) {
                                    ui.trades.take(4).forEach { t -> TradeRow(t, showSymbol = true) { showingTrade = t.id } }
                                }
                            }
                        }
                        item { GroupHeader("Watchlist", action = "Add", onAction = { adding = true }) }
                        if (ui.watchlist.isEmpty()) item {
                            EmptyState(Icons.Outlined.ShowChart, "Your watchlist is empty", "Tap Add stock to follow a company.")
                        } else item {
                            RowGroup(ui.watchlist) { r ->
                                StockLine(r.symbol, r.name, { actions.onOpen(r.symbol) },
                                    middle = { Sparkline(r.trend, Modifier.padding(horizontal = 10.dp).width(56.dp).height(26.dp)) }) {
                                    Text(r.quote?.let { money(it.c, currency = r.currency) } ?: "—", style = MaterialTheme.typography.titleSmall)
                                    Text(pct(r.quote?.dp), style = MaterialTheme.typography.labelMedium, color = gainColor(r.quote?.dp))
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    if (adding) AddStockSheet(ui, actions, onDismiss = { adding = false; actions.onSearch("") })
    ui.allTrades.firstOrNull { it.id == showingTrade }?.let { t ->
        TradeDetailSheet(t, ui.allTrades, ui.quotes[t.symbol], ui.names[t.symbol], onEdit = { showingTrade = null; editingTrade = t.id },
            onDelete = { showingTrade = null; deletingTrade = t }, onDismiss = { showingTrade = null })
    }
    ui.allTrades.firstOrNull { it.id == editingTrade }?.let { t ->
        TradeEditor(t, t.symbol, tickers(ui), ui.portfolios, null, onDismiss = { editingTrade = null }) { actions.onEditTrade(t.id, it); editingTrade = null }
    }
    deletingTrade?.let { t -> ConfirmDeleteTrade(t, onDelete = { actions.onDeleteTrade(t.id); deletingTrade = null }, onKeep = { deletingTrade = null }) }
}

@Composable
private fun Header(ui: StocksUi, onUpdate: () -> Unit) {
    Row(Modifier.statusBarsPadding().padding(top = 16.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            val market = when (ui.marketOpen) { true -> "MARKET OPEN"; false -> "MARKET CLOSED"; null -> "STOCKS" }
            Text(market, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
            Text("Stocks", style = MaterialTheme.typography.headlineMedium)
            ui.updatedAt?.let { at ->
                val t = runCatching { Instant.parse(at).atZone(ZoneId.systemDefault()).format(DateTimeFormatter.ofPattern("d MMM, h:mm a")) }.getOrNull()
                if (t != null) Text("Prices updated $t", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        if (ui.status == StocksStatus.Ready) IconButton(onClick = onUpdate, enabled = !ui.refreshing) {
            if (ui.refreshing) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp) else Icon(Icons.Outlined.Refresh, "Update prices now")
        }
    }
}

@Composable
private fun AlertCard(a: TriggeredAlert, ui: StocksUi, actions: StocksActions) {
    Surface(shape = RoundedCornerShape(16.dp), color = MaterialTheme.colorScheme.primaryContainer, modifier = Modifier.fillMaxWidth().padding(top = 10.dp),
        onClick = { actions.onOpen(a.symbol) }) {
        Row(Modifier.padding(start = 14.dp, end = 4.dp, top = 6.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Outlined.NotificationsActive, null, tint = MaterialTheme.colorScheme.onPrimaryContainer)
            Spacer(Modifier.width(10.dp))
            val cur = ui.watchlist.firstOrNull { it.symbol == a.symbol }?.currency ?: "USD"
            Text("${a.symbol} went ${a.alert.direction} ${money(a.alert.price, currency = cur)}" + (a.alert.triggeredPrice?.let { " — ${money(it, currency = cur)}" } ?: ""),
                style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onPrimaryContainer, modifier = Modifier.weight(1f))
            IconButton(onClick = { actions.onDismissAlert(a.symbol, a.alert.id) }) { Icon(Icons.Outlined.Close, "Dismiss alert") }
        }
    }
}

@Composable
private fun Portfolio(ui: StocksUi, actions: StocksActions) {
    val t = ui.totals ?: return
    if (ui.holdings.isEmpty() && t.realized == 0.0 && t.dividends == 0.0) return
    Surface(shape = RoundedCornerShape(22.dp), color = MaterialTheme.colorScheme.surfaceContainerLowest,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)), modifier = Modifier.fillMaxWidth().padding(top = 10.dp)) {
        Column(Modifier.padding(18.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text((ui.portfolio?.let(::portfolioLabel)?.uppercase() ?: "PORTFOLIO") + " VALUE", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f))
                CurrencySwitch(ui.display, actions.onDisplay)
            }
            Text(money(t.value, currency = ui.display), style = MaterialTheme.typography.displaySmall, fontWeight = FontWeight.Light)
            Row(verticalAlignment = Alignment.CenterVertically) {
                ChangeText(t.dayChange, t.dayChangePct, ui.display)
                Text(" today", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Total gain ", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text(money(t.totalReturn, sign = true, currency = ui.display), style = MaterialTheme.typography.labelLarge, color = gainColor(t.totalReturn))
                Text("  held + sold + dividends", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.outline)
            }
            Spacer(Modifier.height(10.dp))
            SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth().height(36.dp)) {
                listOf("gain" to "Gain / loss", "value" to "Value").forEachIndexed { i, (k, label) ->
                    SegmentedButton(ui.chart == k, { actions.onChart(k) }, SegmentedButtonDefaults.itemShape(i, 2)) { Text(label, style = MaterialTheme.typography.labelMedium) }
                }
            }
            Spacer(Modifier.height(8.dp))
            if (ui.chart == "gain") GainChart(ui.history.map { it.date to it.gain }, { money(it, currency = ui.display) }, height = 150.dp)
            else LineChart(ui.history.map { it.date to it.value }, { money(it, currency = ui.display) },
                second = ui.history.map { it.cost }, secondLabel = "invested", height = 150.dp)
            RangeChips(ui.range, actions.onRange, Modifier.padding(top = 8.dp))
            Spacer(Modifier.height(8.dp))
            StatGrid(listOf(
                Triple("Unrealised gain", "${money(t.gain, sign = true, currency = ui.display)} (${pct(t.gainPct)})", gainColor(t.gain)),
                Triple("Invested", money(t.cost, currency = ui.display), null),
                Triple("Realised gain", money(t.realized, sign = true, currency = ui.display), gainColor(t.realized)),
                Triple("Dividends", money(t.dividends, currency = ui.display), null),
            ))
            if (ui.usdcad != null) Text("US\$1 = C\$${"%.4f".format(ui.usdcad)}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.outline)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AddStockSheet(ui: StocksUi, actions: StocksActions, onDismiss: () -> Unit) {
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = MaterialTheme.colorScheme.background) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp).imePadding().navigationBarsPadding().padding(bottom = 16.dp)) {
            Text("Add a stock", style = MaterialTheme.typography.headlineSmall)
            Text("US and Canadian listings, by ticker or company name.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(12.dp))
            OutlinedTextField(ui.query, actions.onSearch, Modifier.fillMaxWidth(), placeholder = { Text("Apple, SHOP.TO…") }, singleLine = true,
                leadingIcon = { Icon(Icons.Outlined.Search, null) }, shape = RoundedCornerShape(50))
            if (ui.searching) LinearProgressIndicator(Modifier.fillMaxWidth().padding(top = 8.dp))
            Spacer(Modifier.height(10.dp))
            val following = ui.watchlist.map { it.symbol }.toSet()
            if (ui.results.isNotEmpty()) RowGroup(ui.results.take(12)) { r ->
                StockLine(r.symbol, r.name.ifBlank { null } ?: r.exchange, { if (r.symbol !in following) { actions.onAdd(r); onDismiss() } }) {
                    if (r.symbol in following) Text("Following", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.outline)
                    else Surface(shape = CircleShape, color = MaterialTheme.colorScheme.primary) { Icon(Icons.Outlined.Add, "Add ${r.symbol}", Modifier.padding(6.dp).size(18.dp), tint = MaterialTheme.colorScheme.onPrimary) }
                }
            }
            else if (ui.query.isNotBlank() && !ui.searching) Text("No matches yet.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(Arrangement.spacedBy(0.dp).spacing))
        }
    }
}
