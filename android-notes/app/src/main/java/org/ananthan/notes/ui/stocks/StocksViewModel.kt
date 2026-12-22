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
)

private data class Extra(val status: StocksStatus = StocksStatus.Loading, val offline: Boolean = false, val refreshing: Boolean = false,
                         val query: String = "", val searching: Boolean = false, val results: List<SearchResult> = emptyList(), val message: String? = null)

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

    val state: StateFlow<StocksUi> = combine(repo.overview, prefs.display, prefs.range, extra) { o, display, range, x ->
        build(o, display, range, x)
    }.stateIn(viewModelScope, SharingStarted.Eagerly, StocksUi())

    init {
        refresh()
        viewModelScope.launch { online.collect { if (it && extra.value.offline) refresh() } }
    }

    private fun build(o: Overview?, display: String, range: String, x: Extra): StocksUi {
        val base = StocksUi(status = x.status, offline = x.offline, refreshing = x.refreshing, display = display, range = range,
            query = x.query, searching = x.searching, results = x.results, message = x.message)
        if (o == null) return base
        val rate = o.fx?.usdcad ?: 0.0
        val convert = { sym: String -> fxFactor(currencyOf(sym), display, rate) }
        val monthAgo = rangeStart("1M", today())!!
        val ordered = o.items.withIndex().sortedWith(compareBy({ it.value.order ?: Int.MAX_VALUE }, { it.index })).map { it.value }
        val rows = ordered.map { item ->
            val p = position(o.transactions.filter { it.symbol == item.symbol }, item.quote)
            StockRow(item.symbol, item.name, item.quote, currencyOf(item.symbol), p.scaled(convert(item.symbol)),
                o.closes[item.symbol].orEmpty().filter { it.date >= monthAgo }.map { it.adjusted ?: it.c })
        }
        val start = rangeStart(range, today())
        return base.copy(
            status = StocksStatus.Ready,
            totals = totals(rows.map { it.position }),
            history = portfolioHistory(o.transactions, o.closes, convert).filter { start == null || it.date >= start },
            holdings = rows.filter { it.position.shares > 0 }.sortedByDescending { it.position.value },
            watchlist = rows,
            alerts = ordered.flatMap { i -> i.alerts.filter { it.waitingToBeSeen }.map { TriggeredAlert(i.symbol, i.name, it) } },
            updatedAt = o.lastRefresh?.at, marketOpen = o.market?.isOpen, usdcad = o.fx?.usdcad,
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
