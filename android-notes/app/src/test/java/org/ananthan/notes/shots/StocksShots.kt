package org.ananthan.notes.shots

import kotlinx.coroutines.flow.map
import kotlinx.serialization.json.JsonPrimitive
import org.ananthan.notes.stocks.ImportResult
import org.ananthan.notes.stocks.ImportedTrade
import org.ananthan.notes.stocks.PriceTarget
import org.ananthan.notes.stocks.Quote
import org.ananthan.notes.ui.common.Drafts
import org.ananthan.notes.ui.common.Tab
import org.ananthan.notes.ui.stocks.ImportSheet
import org.ananthan.notes.ui.stocks.StockDetailActions
import org.ananthan.notes.ui.stocks.StockDetailScreen
import org.ananthan.notes.ui.stocks.StocksActions
import org.ananthan.notes.ui.stocks.StocksScreen
import org.ananthan.notes.ui.stocks.StocksStatus
import org.ananthan.notes.ui.stocks.StocksUi
import org.ananthan.notes.ui.stocks.TradeDetailBody
import org.ananthan.notes.ui.stocks.TradeEditor
import org.ananthan.notes.ui.stocks.TradesActions
import org.ananthan.notes.ui.stocks.TradesScreen
import org.junit.Test
import org.robolectric.annotation.Config

class StocksShots : ScreenShots() {
    private val pf = Sample.portfolio
    private val trades = Sample.trades

    @Test fun portfolioGain() = both("stocks-gain") { Tabbed(Tab.Stocks) { StocksScreen(pf, StocksActions()) } }
    @Test fun portfolioTfsa() = both("stocks-tfsa") { Tabbed(Tab.Stocks) { StocksScreen(pf.copy(portfolio = "TFSA", chart = "value"), StocksActions()) } }
    @Test fun stocksEmpty() = both("stocks-empty") { Tabbed(Tab.Stocks) { StocksScreen(StocksUi(StocksStatus.Ready), StocksActions()) } }
    @Test fun stockAdd() = both("stock-add", { press("Add a stock") }) { Tabbed(Tab.Stocks) { StocksScreen(pf, StocksActions()) } }
    @Test fun stockDetail() = both("stock-detail") { StockDetailScreen(Sample.apple, StockDetailActions()) }
    @Test fun stockMenu() = both("stock-menu", { press("More") }) { StockDetailScreen(Sample.apple, StockDetailActions()) }
    @Test fun tradesList() = both("trades") { TradesScreen(pf, TradesActions()) }
    @Test fun tradeDetail() = both("trade-detail") { InSheet { TradeDetailBody(trades[6], trades, Quote(c = 38.2), "BCE Inc", {}, {}, {}) } }
    @Test fun tradeEdit() = both("trade-edit") { TradesScreen(pf, TradesActions()); TradeEditor(trades[4], "BCE.TO", emptyList(), listOf("TFSA", "RRSP"), null, Drafts(), {}, {}) }
    @Test fun importPreview() = both("import-preview") {
        TradesScreen(pf, TradesActions())
        ImportSheet(ImportResult(toAdd = 65, portfolios = mapOf("TFSA" to 40, "RRSP" to 25), trades = trades.map { ImportedTrade(it.symbol, it.type, it.quantity, it.price, it.fees, it.date, it.account) },
            problems = listOf("Row 14: “Dividend” trades aren’t imported.")), busy = false, onConfirm = {}, onCancel = {})
    }
    @Test fun changeTicker() = both("change-ticker") { TradesScreen(pf, TradesActions(), startRenaming = true) }
}

@Config(qualifiers = "w411dp-h3300dp-xxhdpi", sdk = [35])
class LongStocksShots : ScreenShots() {
    @Test fun detail() = both("stock-detail-long") { StockDetailScreen(Sample.apple.copy(detail = Sample.apple.detail?.copy(fund = Sample.ratios.mapValues { JsonPrimitive(it.value) }, financials = Sample.years, target = PriceTarget(252.0, 300.0, 184.0, 41, "buy"))), StockDetailActions()) }
}
