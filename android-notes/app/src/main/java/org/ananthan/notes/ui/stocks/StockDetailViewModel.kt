package org.ananthan.notes.ui.stocks

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import org.ananthan.notes.api.ApiException
import org.ananthan.notes.api.AuthExpiredException
import org.ananthan.notes.auth.SessionStore
import org.ananthan.notes.stocks.Position
import org.ananthan.notes.stocks.StockDetail
import org.ananthan.notes.stocks.StocksRepository
import org.ananthan.notes.stocks.TxnInput
import org.ananthan.notes.stocks.position
import org.ananthan.notes.stocks.rangeStart
import java.io.IOException
import java.time.LocalDate

data class StockDetailUi(
    val symbol: String,
    val detail: StockDetail? = null,
    /** In the stock's own currency. */
    val position: Position? = null,
    val range: String = "6M",
    val chart: List<Pair<String, Double>> = emptyList(),
    val loading: Boolean = true,
    val offline: Boolean = false,
    val busy: Boolean = false,
    val noAccess: Boolean = false,
    val message: String? = null,
    /** Every trade moved to this ticker: the page should open it instead. */
    val renamedTo: String? = null,
)

class StockDetailViewModel(
    val symbol: String,
    private val repo: StocksRepository,
    private val session: SessionStore,
    private val today: () -> LocalDate = { LocalDate.now() },
) : ViewModel() {
    private val _state = MutableStateFlow(StockDetailUi(symbol))
    val state: StateFlow<StockDetailUi> = _state.asStateFlow()

    init {
        repo.cachedDetail(symbol)?.let { show(it) }
        reload()
    }

    private fun show(d: StockDetail) {
        val start = rangeStart(_state.value.range, today())
        _state.value = _state.value.copy(
            detail = d, position = position(d.transactions, d.quote),
            chart = d.daily.filter { start == null || it.date >= start }.map { it.date to (it.ac ?: it.c) },
        )
    }

    fun setRange(r: String) { _state.value = _state.value.copy(range = r); _state.value.detail?.let { show(it) } }

    fun reload() { act(busy = false) { show(repo.detail(symbol)) } }

    fun addTrade(input: TxnInput) = act { repo.addTrade(input) }
    fun deleteTrade(id: String) = act { repo.deleteTrade(id) }
    fun editTrade(id: String, input: TxnInput) = act { repo.editTrade(id, input) }
    fun addAlert(direction: String, price: Double) = act { repo.addAlert(symbol, direction, price) }
    fun deleteAlert(id: String) = act { repo.changeAlert(symbol, id, "delete") }
    fun follow() = act { repo.follow(symbol, _state.value.detail?.profile?.name) }
    fun unfollow(withTrades: Boolean) = act { repo.unfollow(symbol, withTrades) }
    /** This stock's ticker changed: moves its trades (everywhere, or in [account] only) to [to]. */
    fun renameSymbol(to: String, account: String?) = act {
        val moved = repo.renameSymbol(symbol, to, account).moved
        val left = repo.overview.value?.transactions?.any { it.symbol == symbol } ?: (account != null)
        _state.value = _state.value.copy(message = "Moved $moved trade${if (moved == 1) "" else "s"} to $to", renamedTo = if (left) null else to)
    }
    fun messageShown() { _state.value = _state.value.copy(message = null) }

    /** A change on the website, then a fresh copy of this stock. */
    private fun act(busy: Boolean = true, block: suspend () -> Unit) {
        viewModelScope.launch {
            _state.value = _state.value.copy(busy = busy)
            try {
                block()
                if (busy) show(repo.detail(symbol))
                _state.value = _state.value.copy(offline = false)
            } catch (_: AuthExpiredException) {
                session.markExpired()
            } catch (e: ApiException) {
                _state.value = _state.value.copy(noAccess = e.code == 403, message = e.message)
            } catch (_: IOException) {
                _state.value = _state.value.copy(offline = true, message = if (busy) "You're offline. Try again when connected." else null)
            }
            _state.value = _state.value.copy(busy = false, loading = false)
        }
    }
}
