package org.ananthan.notes.data

import org.ananthan.notes.api.ApiException
import org.ananthan.notes.api.AuthExpiredException
import org.ananthan.notes.api.StocksRemote
import org.ananthan.notes.stocks.Close
import org.ananthan.notes.stocks.Fx
import org.ananthan.notes.stocks.LastRefresh
import org.ananthan.notes.stocks.Overview
import org.ananthan.notes.stocks.OverviewItem
import org.ananthan.notes.stocks.Quote
import org.ananthan.notes.stocks.SearchResult
import org.ananthan.notes.stocks.StockAlert
import org.ananthan.notes.stocks.StockDetail
import org.ananthan.notes.stocks.Txn
import org.ananthan.notes.stocks.TxnInput
import java.io.IOException

/** In-memory stock tracker for tests: AAPL (US) held, SHOP.TO (Canadian) held, MSFT watched. */
class FakeStocks : StocksRemote {
    var offline = false
    var forbidden = false
    var refreshedAt = "2026-12-22T15:00:00Z"
    val refreshCalls = mutableListOf<Boolean>()
    val alertChanges = mutableListOf<Triple<String, String, String>>()
    val follows = mutableListOf<String>()
    var tradeError: String? = null
    val items = mutableListOf(
        OverviewItem("AAPL", "Apple Inc", quote = Quote(c = 120.0, d = 2.0, dp = 1.69, pc = 118.0),
            alerts = listOf(StockAlert("A1", "above", 119.0, triggeredAt = "2026-12-22T15:00:00Z", triggeredPrice = 120.0, seen = false))),
        OverviewItem("SHOP.TO", "Shopify Inc", quote = Quote(c = 150.0, d = -3.0, dp = -1.96, pc = 153.0)),
        OverviewItem("MSFT", "Microsoft", quote = Quote(c = 400.0, d = 4.0, dp = 1.0, pc = 396.0)),
    )
    val trades = mutableListOf(
        Txn("X1", "AAPL", "buy", 10.0, 100.0, date = "2026-01-02"),
        Txn("X2", "SHOP.TO", "buy", 2.0, 100.0, date = "2026-02-02"),
    )
    private var n = 10

    private fun gate() {
        if (offline) throw IOException("offline")
        if (forbidden) throw ApiException(403, "You do not have access to this feature.")
    }

    override suspend fun stocks(): Overview {
        gate()
        return Overview(items.toList(), trades.toList(), mapOf(
            "AAPL" to listOf(Close("2026-12-01", 110.0), Close("2026-12-19", 115.0), Close("2026-12-22", 120.0)),
            "SHOP.TO" to listOf(Close("2026-12-01", 140.0), Close("2026-12-22", 150.0)),
            "MSFT" to listOf(Close("2026-12-22", 400.0)),
        ), LastRefresh(true, refreshedAt, updated = 3), fx = Fx(1.37))
    }

    override suspend fun stock(symbol: String): StockDetail {
        gate()
        val item = items.firstOrNull { it.symbol == symbol }
        return StockDetail(symbol, following = item != null, quote = item?.quote, alerts = item?.alerts.orEmpty(),
            transactions = trades.filter { it.symbol == symbol })
    }

    override suspend fun searchStocks(query: String): List<SearchResult> { gate(); return listOf(SearchResult("NVDA", "NVIDIA Corp")) }
    override suspend fun follow(symbol: String, name: String?) { gate(); follows += symbol; items += OverviewItem(symbol, name, quote = Quote(c = 1.0)) }
    override suspend fun unfollow(symbol: String, withTrades: Boolean) { gate(); items.removeAll { it.symbol == symbol }; if (withTrades) trades.removeAll { it.symbol == symbol } }
    override suspend fun addTrade(input: TxnInput): Txn {
        gate()
        tradeError?.let { throw ApiException(400, it) }
        return Txn("X${n++}", input.symbol, input.type, input.quantity, input.price, input.fees, input.date, input.account, input.notes).also { trades += it }
    }
    val edits = mutableListOf<Pair<String, TxnInput>>()
    override suspend fun editTrade(id: String, input: TxnInput) {
        gate(); tradeError?.let { throw ApiException(400, it) }
        edits += id to input
        val i = trades.indexOfFirst { it.id == id }
        trades[i] = trades[i].copy(symbol = input.symbol, type = input.type, quantity = input.quantity, price = input.price, fees = input.fees, date = input.date, account = input.account, notes = input.notes)
    }
    val renames = mutableListOf<Triple<String, String, String?>>()
    override suspend fun renameSymbol(from: String, to: String, account: String?): org.ananthan.notes.stocks.RenameResult {
        gate(); tradeError?.let { throw ApiException(404, it) }
        renames += Triple(from, to, account)
        var moved = 0
        trades.replaceAll { if (it.symbol == from && (account == null || it.account == account)) { moved++; it.copy(symbol = to) } else it }
        return org.ananthan.notes.stocks.RenameResult(moved, to)
    }
    val imports = mutableListOf<Pair<String, Boolean>>()
    override suspend fun importTrades(csv: String, preview: Boolean): org.ananthan.notes.stocks.ImportResult {
        gate(); imports += csv to preview
        val r = org.ananthan.notes.stocks.ImportResult(toAdd = 2, alreadyImported = 0, portfolios = mapOf("TFSA" to 2), problems = listOf("Row 9: “Dividend” trades aren’t imported."),
            added = if (preview) 0 else 2)
        if (!preview) { trades += Txn("I1", "MSFT", "buy", 1.0, 300.0, date = "2025-01-02", account = "TFSA"); trades += Txn("I2", "MSFT", "sell", 1.0, 350.0, date = "2025-06-02", account = "TFSA") }
        return r
    }
    override suspend fun deleteTrade(id: String) { gate(); trades.removeAll { it.id == id } }
    override suspend fun addAlert(symbol: String, direction: String, price: Double) {
        gate()
        val i = items.indexOfFirst { it.symbol == symbol }
        items[i] = items[i].copy(alerts = items[i].alerts + StockAlert("A${n++}", direction, price))
    }
    override suspend fun changeAlert(symbol: String, id: String, action: String) {
        gate(); alertChanges += Triple(symbol, id, action)
        val i = items.indexOfFirst { it.symbol == symbol }
        items[i] = items[i].copy(alerts = if (action == "delete") items[i].alerts.filter { it.id != id } else items[i].alerts.map { if (it.id == id) it.copy(seen = true) else it })
    }
    override suspend fun refreshPrices(auto: Boolean): LastRefresh? { gate(); refreshCalls += auto; refreshedAt = "2026-12-22T18:00:00Z"; return LastRefresh(true, refreshedAt) }
    @Suppress("unused") private fun signedOut(): Nothing = throw AuthExpiredException()
}
