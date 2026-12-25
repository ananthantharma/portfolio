package org.ananthan.notes.stocks

import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import kotlinx.serialization.KSerializer
import kotlinx.serialization.json.Json
import org.ananthan.notes.api.StocksRemote
import java.io.File

/**
 * The stock tracker on the phone. Stocks live on the website (prices change all the time), so changes
 * go straight there; the last answers are kept in files so the screens still show something offline.
 */
class StocksRepository(
    private val dir: File,
    private val remote: StocksRemote,
    private val io: CoroutineDispatcher = Dispatchers.IO,
) {
    private val json = Json { ignoreUnknownKeys = true; explicitNulls = false; encodeDefaults = true; coerceInputValues = true }
    private val overviewFile = File(dir, "overview.json")
    private val _overview = MutableStateFlow(read(overviewFile, Overview.serializer()))

    /** Last overview seen (from the website or the phone's copy). */
    val overview: StateFlow<Overview?> = _overview.asStateFlow()

    suspend fun load(): Overview = remote.stocks().also { _overview.value = it; write(overviewFile, Overview.serializer(), it) }

    fun cachedDetail(symbol: String): StockDetail? = read(detailFile(symbol), StockDetail.serializer())

    suspend fun detail(symbol: String): StockDetail = remote.stock(symbol).also { write(detailFile(symbol), StockDetail.serializer(), it) }

    suspend fun search(query: String) = remote.searchStocks(query)

    /** Ask the website for new prices; [auto] only when they are over 3 hours old. Then reload. */
    suspend fun updatePrices(auto: Boolean): LastRefresh? = remote.refreshPrices(auto).also { load() }

    suspend fun follow(symbol: String, name: String?) { remote.follow(symbol, name); load() }
    suspend fun unfollow(symbol: String, withTrades: Boolean) { remote.unfollow(symbol, withTrades); load() }
    suspend fun addTrade(input: TxnInput) { remote.addTrade(input); load() }
    suspend fun deleteTrade(id: String) { remote.deleteTrade(id); load() }
    suspend fun editTrade(id: String, input: TxnInput) { remote.editTrade(id, input); load() }
    suspend fun renameSymbol(from: String, to: String, account: String?): RenameResult = remote.renameSymbol(from, to, account).also { load() }
    suspend fun previewImport(csv: String): ImportResult = remote.importTrades(csv, preview = true)
    suspend fun import(csv: String): ImportResult = remote.importTrades(csv, preview = false).also { load() }
    suspend fun addAlert(symbol: String, direction: String, price: Double) { remote.addAlert(symbol, direction, price); load() }
    suspend fun changeAlert(symbol: String, id: String, action: String) { remote.changeAlert(symbol, id, action); load() }

    private fun detailFile(symbol: String) = File(dir, "detail-" + symbol.replace(Regex("[^A-Za-z0-9.-]"), "_") + ".json")

    private fun <T> read(file: File, s: KSerializer<T>): T? =
        runCatching { if (file.exists()) json.decodeFromString(s, file.readText()) else null }.getOrNull()

    private suspend fun <T> write(file: File, s: KSerializer<T>, value: T) = withContext(io) {
        runCatching { dir.mkdirs(); val tmp = File(dir, file.name + ".tmp"); tmp.writeText(json.encodeToString(s, value)); tmp.renameTo(file) }
    }
}
