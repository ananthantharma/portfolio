package org.ananthan.notes.ui.stocks

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import org.ananthan.notes.api.ApiException
import org.ananthan.notes.api.AuthExpiredException
import org.ananthan.notes.auth.SessionStore
import org.ananthan.notes.stocks.HistoryPoint
import org.ananthan.notes.stocks.ImportResult
import org.ananthan.notes.stocks.Txn
import org.ananthan.notes.stocks.TxnInput
import org.ananthan.notes.stocks.inPortfolio
import org.ananthan.notes.stocks.portfolioNames
import org.ananthan.notes.stocks.Overview
import org.ananthan.notes.stocks.Position
import org.ananthan.notes.stocks.Quote
import org.ananthan.notes.stocks.SearchResult
import org.ananthan.notes.stocks.StockAlert
import org.ananthan.notes.stocks.StockPrefs
import org.ananthan.notes.stocks.StocksRepository
import org.ananthan.notes.stocks.Totals
import org.ananthan.notes.stocks.currencyOf
import org.ananthan.notes.stocks.fxFactor
import org.ananthan.notes.stocks.portfolioHistory
import org.ananthan.notes.stocks.position
import org.ananthan.notes.stocks.rangeStart
import org.ananthan.notes.stocks.totals
import java.io.IOException
import java.time.Duration
import java.time.Instant
import java.time.LocalDate

enum class StocksStatus { Loading, Ready, NoAccess, Failed }

/** One stock on the main screen. [position] is in the display currency; [trend] is the last month's closes. */
data class StockRow(val symbol: String, val name: String?, val quote: Quote?, val currency: String, val position: Position, val trend: List<Double>)

data class TriggeredAlert(val symbol: String, val name: String?, val alert: StockAlert)

data class StocksUi(
    val status: StocksStatus = StocksStatus.Loading,
    val offline: Boolean = false,
    val refreshing: Boolean = false,
    val display: String = "CAD",
    val range: String = "1Y",
    val totals: Totals? = null,
    val history: List<HistoryPoint> = emptyList(),
    val holdings: List<StockRow> = emptyList(),
    val watchlist: List<StockRow> = emptyList(),
    val alerts: List<TriggeredAlert> = emptyList(),
    val updatedAt: String? = null,
    val marketOpen: Boolean? = null,
    val usdcad: Double? = null,
    val query: String = "",
    val searching: Boolean = false,
    val results: List<SearchResult> = emptyList(),
    val message: String? = null,
    /** Portfolios in use (a trade's account); "" is trades with none. */
    val portfolios: List<String> = emptyList(),
    /** The one shown; null is all. */
    val portfolio: String? = null,
    /** "gain" or "value". */
    val chart: String = "gain",
    /** The portfolio's trades, newest first. */
    val trades: List<Txn> = emptyList(),
    /** Every trade (for working out one trade's details in its own portfolio). */
    val allTrades: List<Txn> = emptyList(),
    val quotes: Map<String, Quote> = emptyMap(),
    val names: Map<String, String> = emptyMap(),
    /** An import waiting to be confirmed (the preview), and the file's text. */
    val importing: ImportResult? = null,
    val busy: Boolean = false,
)

private data class Extra(val status: StocksStatus = StocksStatus.Loading, val offline: Boolean = false, val refreshing: Boolean = false,
                         val query: String = "", val searching: Boolean = false, val results: List<SearchResult> = emptyList(), val message: String? = null,
                         val importing: ImportResult? = null, val importText: String? = null, val busy: Boolean = false)

private data class Choices(val display: String, val range: String, val portfolio: String?, val chart: String)

class StocksViewModel(
    private val repo: StocksRepository,
    private val session: SessionStore,
    online: StateFlow<Boolean>,
    private val prefs: StockPrefs,
    private val now: () -> Instant = { Instant.now() },
    private val today: () -> LocalDate = { LocalDate.now() },
) : ViewModel() {
    private val extra = MutableStateFlow(Extra(status = if (repo.overview.value != null) StocksStatus.Ready else StocksStatus.Loading))
    private var searchJob: Job? = null

    private val choices = combine(prefs.display, prefs.range, prefs.portfolio, prefs.chart) { d, r, p, c -> Choices(d, r, p, c) }

    val state: StateFlow<StocksUi> = combine(repo.overview, choices, extra) { o, c, x ->
        build(o, c, x)
    }.stateIn(viewModelScope, SharingStarted.Eagerly, StocksUi())

    init {
        refresh()
        viewModelScope.launch { online.collect { if (it && extra.value.offline) refresh() } }
    }

    private fun build(o: Overview?, c: Choices, x: Extra): StocksUi {
        val display = c.display; val range = c.range
        val base = StocksUi(status = x.status, offline = x.offline, refreshing = x.refreshing, display = display, range = range,
            query = x.query, searching = x.searching, results = x.results, message = x.message, chart = c.chart, importing = x.importing, busy = x.busy)
        if (o == null) return base
        val names = portfolioNames(o.transactions)
        // A portfolio that no longer has trades falls back to all of them
        val portfolio = c.portfolio?.takeIf { it in names }
        val txns = inPortfolio(o.transactions, portfolio)
        val rate = o.fx?.usdcad ?: 0.0
        val convert = { sym: String -> fxFactor(currencyOf(sym), display, rate) }
        val monthAgo = rangeStart("1M", today())!!
        val ordered = o.items.withIndex().sortedWith(compareBy({ it.value.order ?: Int.MAX_VALUE }, { it.index })).map { it.value }
        val rows = ordered.map { item ->
            val p = position(txns.filter { it.symbol == item.symbol }, item.quote)
            StockRow(item.symbol, item.name, item.quote, currencyOf(item.symbol), p.scaled(convert(item.symbol)),
                o.closes[item.symbol].orEmpty().filter { it.date >= monthAgo }.map { it.adjusted ?: it.c })
        }
        val start = rangeStart(range, today())
        return base.copy(
            status = StocksStatus.Ready,
            totals = totals(rows.map { it.position }),
            history = portfolioHistory(txns, o.closes, convert).filter { start == null || it.date >= start },
            holdings = rows.filter { it.position.shares > 0 }.sortedByDescending { it.position.value },
            watchlist = rows,
            alerts = ordered.flatMap { i -> i.alerts.filter { it.waitingToBeSeen }.map { TriggeredAlert(i.symbol, i.name, it) } },
            updatedAt = o.lastRefresh?.at, marketOpen = o.market?.isOpen, usdcad = o.fx?.usdcad,
            portfolios = names, portfolio = portfolio,
            trades = txns.sortedWith(compareByDescending<Txn> { it.date }.thenByDescending { it.id }),
            allTrades = o.transactions,
            quotes = o.items.mapNotNull { i -> i.quote?.let { i.symbol to it } }.toMap(),
            names = o.items.mapNotNull { i -> i.name?.let { i.symbol to it } }.toMap(),
        )
    }

    /** Reload; and when prices are over 3 hours old, ask the website to update them first (as its page does). */
    fun refresh() {
        viewModelScope.launch {
            extra.value = extra.value.copy(refreshing = true)
            call {
                val o = repo.load()
                val at = o.lastRefresh?.at?.let { runCatching { Instant.parse(it) }.getOrNull() }
                if (at == null || Duration.between(at, now()) > Duration.ofHours(3)) repo.updatePrices(auto = true)
            }
            extra.value = extra.value.copy(refreshing = false)
        }
    }

    /** "Update prices now" (the website allows one update a minute). */
    fun updatePrices() {
        viewModelScope.launch {
            extra.value = extra.value.copy(refreshing = true)
            call { repo.updatePrices(auto = false) }
            extra.value = extra.value.copy(refreshing = false)
        }
    }

    fun setDisplay(c: String) { viewModelScope.launch { prefs.setDisplay(c) } }
    fun setPortfolio(p: String?) { viewModelScope.launch { prefs.setPortfolio(p) } }
    fun setChart(c: String) { viewModelScope.launch { prefs.setChart(c) } }

    fun addTrade(input: TxnInput) = trade("Trade added") { repo.addTrade(input) }
    fun editTrade(id: String, input: TxnInput) = trade("Trade saved") { repo.editTrade(id, input) }
    fun deleteTrade(id: String) = trade("Trade deleted") { repo.deleteTrade(id) }

    /** A ticker changed: moves its trades (everywhere, or in [account] only) to [to]. */
    fun renameSymbol(from: String, to: String, account: String?) {
        viewModelScope.launch {
            extra.value = extra.value.copy(busy = true)
            var moved = 0
            if (call { moved = repo.renameSymbol(from, to, account).moved }) {
                extra.value = extra.value.copy(message = "Moved $moved trade${if (moved == 1) "" else "s"} to $to")
            }
            extra.value = extra.value.copy(busy = false)
        }
    }

    private fun trade(done: String, block: suspend () -> Unit) {
        viewModelScope.launch {
            extra.value = extra.value.copy(busy = true)
            if (call(block)) extra.value = extra.value.copy(message = done)
            extra.value = extra.value.copy(busy = false)
        }
    }

    /** Reads a file from another app and shows what it would add; nothing is saved yet. */
    fun previewImport(csv: String) {
        viewModelScope.launch {
            extra.value = extra.value.copy(busy = true)
            call { extra.value = extra.value.copy(importing = repo.previewImport(csv), importText = csv) }
            extra.value = extra.value.copy(busy = false)
        }
    }

    fun confirmImport() {
        val text = extra.value.importText ?: return
        viewModelScope.launch {
            extra.value = extra.value.copy(busy = true)
            var added = 0
            if (call { added = repo.import(text).added }) extra.value = extra.value.copy(importing = null, importText = null,
                message = if (added == 1) "Imported 1 trade" else "Imported $added trades")
            extra.value = extra.value.copy(busy = false)
        }
    }

    fun cancelImport() { extra.value = extra.value.copy(importing = null, importText = null) }
    fun setRange(r: String) { viewModelScope.launch { prefs.setRange(r) } }
    fun dismissAlert(symbol: String, id: String) { viewModelScope.launch { call { repo.changeAlert(symbol, id, "seen") } } }
    fun messageShown() { extra.value = extra.value.copy(message = null) }

    fun search(q: String) {
        extra.value = extra.value.copy(query = q)
        searchJob?.cancel()
        if (q.isBlank()) { extra.value = extra.value.copy(results = emptyList(), searching = false); return }
        searchJob = viewModelScope.launch {
            delay(300)
            extra.value = extra.value.copy(searching = true)
            call { extra.value = extra.value.copy(results = repo.search(q.trim())) }
            extra.value = extra.value.copy(searching = false)
        }
    }

    fun add(result: SearchResult) {
        viewModelScope.launch {
            extra.value = extra.value.copy(refreshing = true)
            if (call { repo.follow(result.symbol, result.name.ifBlank { null }) }) extra.value = extra.value.copy(message = "Added ${result.symbol}", query = "", results = emptyList())
            extra.value = extra.value.copy(refreshing = false)
        }
    }

    /** Runs a website call; problems become screen state. True when it worked. */
    private suspend fun call(block: suspend () -> Unit): Boolean = try {
        block()
        extra.value = extra.value.copy(status = StocksStatus.Ready, offline = false)
        true
    } catch (e: AuthExpiredException) {
        session.markExpired(); false
    } catch (e: ApiException) {
        extra.value = when {
            e.code == 403 -> extra.value.copy(status = StocksStatus.NoAccess)
            repo.overview.value == null -> extra.value.copy(status = StocksStatus.Failed, message = e.message)
            else -> extra.value.copy(message = e.message)
        }
        false
    } catch (_: IOException) {
        extra.value = extra.value.copy(offline = true, status = if (repo.overview.value != null) StocksStatus.Ready else StocksStatus.Failed)
        false
    }
}
