package org.ananthan.notes.shots

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Scaffold
import androidx.compose.ui.Modifier
import org.ananthan.notes.stocks.HistoryPoint
import org.ananthan.notes.stocks.Profile
import org.ananthan.notes.stocks.Quote
import org.ananthan.notes.stocks.Rating
import org.ananthan.notes.stocks.StockAlert
import org.ananthan.notes.stocks.StockDetail
import org.ananthan.notes.stocks.Txn
import org.ananthan.notes.stocks.position
import org.ananthan.notes.stocks.totals
import org.ananthan.notes.ui.common.BottomBar
import org.ananthan.notes.ui.common.Tab
import org.ananthan.notes.ui.stocks.StockDetailActions
import org.ananthan.notes.ui.stocks.StockDetailScreen
import org.ananthan.notes.ui.stocks.StockDetailUi
import org.ananthan.notes.ui.stocks.StockRow
import org.ananthan.notes.ui.stocks.StocksActions
import org.ananthan.notes.ui.stocks.StocksScreen
import org.ananthan.notes.ui.stocks.StocksStatus
import org.ananthan.notes.ui.stocks.StocksUi
import org.ananthan.notes.ui.stocks.TriggeredAlert
import org.junit.Test
import java.time.LocalDate
import kotlin.math.sin

class StocksShots : ScreenShots() {
    private fun wave(n: Int, base: Double, amp: Double, drift: Double, seed: Double) = (0 until n).map { base + amp * sin(it / 4.0 + seed) + drift * it }
    private fun row(sym: String, name: String, c: Double, d: Double, shares: Double, cost: Double, cur: String = "USD", f: Double = 1.0, seed: Double = 0.0): StockRow {
        val q = Quote(c = c, d = d, dp = d / (c - d) * 100, pc = c - d)
        val p = position(if (shares > 0) listOf(Txn("t", sym, "buy", shares, cost, date = "2026-01-02")) else emptyList(), q).scaled(f)
        return StockRow(sym, name, q, cur, p, wave(22, c * 0.95, c * 0.03, c * 0.003 * (if (d > 0) 1 else -1), seed))
    }
    private val rows = listOf(
        row("AAPL", "Apple Inc", 248.12, 3.41, 40.0, 180.0, f = 1.37, seed = 1.0),
        row("SHOP.TO", "Shopify Inc", 151.30, -2.95, 60.0, 98.0, cur = "CAD", seed = 2.0),
        row("NVDA", "NVIDIA Corp", 137.80, 2.12, 25.0, 61.0, f = 1.37, seed = 3.0),
        row("MSFT", "Microsoft Corp", 436.60, -1.10, 0.0, 0.0, seed = 4.0),
        row("ORCL", "Oracle Corp", 171.40, 0.85, 0.0, 0.0, seed = 5.0),
    )
    private val start = LocalDate.parse("2026-01-02")
    private val history = (0 until 240).map { i ->
        HistoryPoint(start.plusDays(i.toLong() * 3 / 2).toString(), 24_000 + i * 52.0 + 1400 * sin(i / 13.0), 21_000.0 + (if (i > 120) 1200 else 0))
    }
    private val ui = StocksUi(StocksStatus.Ready, display = "CAD", range = "1Y", totals = totals(rows.map { it.position }), history = history,
        holdings = rows.filter { it.position.shares > 0 }.sortedByDescending { it.position.value }, watchlist = rows,
        alerts = listOf(TriggeredAlert("NVDA", "NVIDIA Corp", StockAlert("A1", "above", 135.0, triggeredAt = "2026-12-22T15:00:00Z", triggeredPrice = 137.8))),
        updatedAt = "2026-12-22T15:00:00Z", marketOpen = true, usdcad = 1.3712)

    @Test fun stocks() = shot("stocks") {
        Scaffold(bottomBar = { BottomBar(Tab.Stocks) {} }) { p -> Box(Modifier.padding(p)) { StocksScreen(ui, StocksActions()) } }
    }
    @Test fun stocksDark() = shot("stocks-dark", dark = true) {
        Scaffold(bottomBar = { BottomBar(Tab.Stocks) {} }) { p -> Box(Modifier.padding(p)) { StocksScreen(ui, StocksActions()) } }
    }
    @Test fun stockDetail() = shot("stock-detail") {
        val txns = listOf(Txn("t1", "AAPL", "buy", 30.0, 170.0, 4.95, "2026-01-02", "TFSA"), Txn("t2", "AAPL", "buy", 10.0, 210.0, 4.95, "2026-06-10", "TFSA"))
        val q = Quote(c = 248.12, d = 3.41, dp = 1.39, h = 249.9, l = 244.1, o = 245.0, pc = 244.71)
        val d = StockDetail("AAPL", following = true, profile = Profile("Apple Inc", exchange = "NASDAQ", industry = "Technology", country = "US", ipo = "1980-12-12", marketCap = 3_760_000.0),
            quote = q, recommendations = listOf(Rating("2026-12-01", 14, 22, 9, 2, 0)), alerts = listOf(StockAlert("A2", "below", 220.0)), transactions = txns,
            peers = listOf("MSFT", "GOOG", "DELL"))
        val chart = (0 until 120).map { i -> start.plusDays(60L + i).toString() to (205 + i * 0.35 + 9 * sin(i / 7.0)) }
        StockDetailScreen(StockDetailUi("AAPL", d, position(txns, q), "6M", chart, loading = false), StockDetailActions())
    }

    // Portfolios, gain/loss and trades (made-up trades)
    private val trades = listOf(
        Txn("p1", "GOOG.NE", "buy", 100.0, 12.10, 4.50, "2023-03-01", "RRSP"),
        Txn("p2", "GOOG.NE", "sell", 50.0, 19.40, 4.50, "2023-10-02", "RRSP"),
        Txn("p3", "TSLA.NE", "buy", 150.0, 21.00, 4.50, "2023-10-02", "RRSP"),
        Txn("p4", "TSLA.NE", "sell", 150.0, 17.20, 4.50, "2024-04-01", "RRSP"),
        Txn("p5", "MSFT.TO", "buy", 150.0, 28.10, 5.00, "2024-05-01", "TFSA"),
        Txn("p6", "NVDA.TO", "buy", 220.0, 24.80, 5.00, "2024-08-05", "TFSA"),
        Txn("p7", "MSFT.TO", "sell", 50.0, 37.00, 5.00, "2026-11-02", "TFSA"),
        Txn("p8", "ADBE", "buy", 4.0, 450.00, 5.00, "2023-07-03", "RRSP"),
        Txn("p9", "ADBE", "sell", 4.0, 462.00, 5.00, "2023-07-17", "RRSP"),
    )
    private val gainHistory = (0 until 300).map { i ->
        val g = -900 + i * 14.0 + 1600 * sin(i / 17.0) - (if (i in 90..150) 2200 else 0)
        HistoryPoint(LocalDate.parse("2023-03-01").plusDays(i * 4L).toString(), 9000 + g, 9000.0, g)
    }
    private val pf = ui.copy(portfolios = listOf("TFSA", "RRSP"), portfolio = null, chart = "gain", history = gainHistory,
        trades = trades.sortedByDescending { it.date }, allTrades = trades,
        quotes = mapOf("MSFT.TO" to Quote(c = 38.2), "NVDA.TO" to Quote(c = 41.5), "GOOG.NE" to Quote(c = 47.1)),
        names = mapOf("MSFT.TO" to "Microsoft CDR", "NVDA.TO" to "NVIDIA CDR", "GOOG.NE" to "Alphabet CDR"))

    @Test fun portfolioGain() = shot("stocks-gain") {
        Scaffold(bottomBar = { BottomBar(Tab.Stocks) {} }) { p -> Box(Modifier.padding(p)) { StocksScreen(pf.copy(alerts = emptyList()), StocksActions()) } }
    }
    @Test fun portfolioTfsa() = shot("stocks-tfsa") {
        Scaffold(bottomBar = { BottomBar(Tab.Stocks) {} }) { p -> Box(Modifier.padding(p)) { StocksScreen(pf.copy(alerts = emptyList(), portfolio = "TFSA", chart = "value"), StocksActions()) } }
    }
    @Test fun tradesList() = shot("trades") { org.ananthan.notes.ui.stocks.TradesScreen(pf, org.ananthan.notes.ui.stocks.TradesActions()) }
    @Test fun tradeDetail() = shot("trade-detail") {
        org.ananthan.notes.ui.stocks.TradeDetailSheet(trades[6], trades, Quote(c = 38.2), "Microsoft CDR", {}, {}, {})
    }
    @Test fun tradeEdit() = shot("trade-edit") {
        org.ananthan.notes.ui.stocks.TradeEditor(trades[4], "MSFT.TO", emptyList(), listOf("TFSA", "RRSP"), null, {}, {})
    }
    @Test fun importPreview() = shot("import-preview") {
        org.ananthan.notes.ui.stocks.ImportSheet(org.ananthan.notes.stocks.ImportResult(toAdd = 65, portfolios = mapOf("TFSA" to 40, "RRSP" to 25),
            trades = trades.map { org.ananthan.notes.stocks.ImportedTrade(it.symbol, it.type, it.quantity, it.price, it.fees, it.date, it.account) },
            problems = listOf("Row 14: “Dividend” trades aren’t imported.")), busy = false, onConfirm = {}, onCancel = {})
    }
    @Test fun changeTicker() = shot("change-ticker") { org.ananthan.notes.ui.stocks.TradesScreen(pf, org.ananthan.notes.ui.stocks.TradesActions(), startRenaming = true) }
}
