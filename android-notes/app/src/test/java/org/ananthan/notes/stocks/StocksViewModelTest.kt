package org.ananthan.notes.stocks

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.ananthan.notes.data.FakeStocks
import org.ananthan.notes.ui.TestEnv
import org.ananthan.notes.ui.stocks.StockDetailViewModel
import org.ananthan.notes.ui.stocks.StocksStatus
import org.ananthan.notes.ui.stocks.StocksViewModel
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.nio.file.Files
import java.time.Instant
import java.time.LocalDate

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
class StocksViewModelTest {
    private val dispatcher = StandardTestDispatcher()
    private lateinit var env: TestEnv
    private lateinit var remote: FakeStocks
    private lateinit var repo: StocksRepository
    private val dir = Files.createTempDirectory("stocks").toFile()
    private val now = Instant.parse("2026-12-22T16:00:00Z")

    @Before fun setUp() {
        Dispatchers.setMain(dispatcher)
        env = TestEnv(dispatcher)
        remote = FakeStocks()
        repo = StocksRepository(dir, remote, dispatcher)
    }
    @After fun tearDown() { env.db.close(); Dispatchers.resetMain() }

    private fun vm() = StocksViewModel(repo, env.session, env.online, StockPrefs(env.prefs), { now }) { LocalDate.parse("2026-12-22") }

    @Test fun totalsAreInCanadianDollarsByDefault() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        val ui = vm.state.value
        assertEquals(StocksStatus.Ready, ui.status)
        assertEquals("CAD", ui.display)
        assertEquals(10 * 120 * 1.37 + 2 * 150.0, ui.totals!!.value, 1e-6)
        assertEquals(listOf("AAPL", "SHOP.TO"), ui.holdings.map { it.symbol })
        assertEquals(listOf("AAPL", "SHOP.TO", "MSFT"), ui.watchlist.map { it.symbol })
        assertEquals(listOf(110.0, 115.0, 120.0), ui.watchlist[0].trend)
    }

    @Test fun theCurrencyChoiceIsRemembered() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        vm.setDisplay("USD"); advanceUntilIdle()
        assertEquals(1200 + 300 / 1.37, vm.state.value.totals!!.value, 1e-6)
        assertEquals("USD", vm().also { advanceUntilIdle() }.state.value.display)
    }

    @Test fun pricesUpdateOnOpenOnlyWhenOverThreeHoursOld() = runTest(dispatcher) {
        vm(); advanceUntilIdle()
        assertEquals(emptyList<Boolean>(), remote.refreshCalls) // updated an hour ago
        remote.refreshedAt = "2026-12-22T11:00:00Z"
        vm(); advanceUntilIdle()
        assertEquals(listOf(true), remote.refreshCalls)
    }

    @Test fun withoutPermissionItSaysSo() = runTest(dispatcher) {
        remote.forbidden = true
        val vm = vm(); advanceUntilIdle()
        assertEquals(StocksStatus.NoAccess, vm.state.value.status)
    }

    @Test fun offlineShowsTheLastPricesSeen() = runTest(dispatcher) {
        vm(); advanceUntilIdle()
        remote.offline = true
        val again = StocksViewModel(StocksRepository(dir, remote, dispatcher), env.session, env.online, StockPrefs(env.prefs), { now }) { LocalDate.parse("2026-12-22") }
        advanceUntilIdle()
        assertTrue(again.state.value.offline)
        assertEquals(3, again.state.value.watchlist.size)
    }

    @Test fun triggeredAlertsShowAndCanBeDismissed() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        assertEquals(listOf("AAPL" to "A1"), vm.state.value.alerts.map { it.symbol to it.alert.id })
        vm.dismissAlert("AAPL", "A1"); advanceUntilIdle()
        assertEquals(Triple("AAPL", "A1", "seen"), remote.alertChanges.single())
        assertTrue(vm.state.value.alerts.isEmpty())
    }

    @Test fun searchingAndAddingAStock() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        vm.search("nvi"); advanceTimeBy(400); advanceUntilIdle()
        assertEquals(listOf("NVDA"), vm.state.value.results.map { it.symbol })
        vm.add(vm.state.value.results.single()); advanceUntilIdle()
        assertEquals(listOf("NVDA"), remote.follows)
        assertTrue(vm.state.value.watchlist.any { it.symbol == "NVDA" })
    }

    @Test fun detailShowsPositionAndRecordsTrades() = runTest(dispatcher) {
        vm(); advanceUntilIdle()
        val d = StockDetailViewModel("AAPL", repo, env.session, { LocalDate.parse("2026-12-22") }); advanceUntilIdle()
        assertEquals(10.0, d.state.value.position!!.shares, 1e-9)
        d.addTrade(TxnInput("AAPL", "sell", 4.0, 130.0, 0.0, "2026-12-22")); advanceUntilIdle()
        assertEquals(6.0, d.state.value.position!!.shares, 1e-9)
        assertEquals(6.0, repo.overview.value!!.transactions.filter { it.symbol == "AAPL" }.let { position(it, null).shares }, 1e-9)
        remote.tradeError = "You held 6 shares of AAPL on 2026-12-22."
        d.addTrade(TxnInput("AAPL", "sell", 9.0, 130.0, 0.0, "2026-12-22")); advanceUntilIdle()
        assertEquals("You held 6 shares of AAPL on 2026-12-22.", d.state.value.message)
        d.addAlert("below", 100.0); advanceUntilIdle()
        assertNotNull(d.state.value.detail!!.alerts.firstOrNull { it.direction == "below" })
        d.unfollow(withTrades = false); advanceUntilIdle()
        assertFalse(d.state.value.detail!!.following)
        assertNull(repo.overview.value!!.items.firstOrNull { it.symbol == "AAPL" })
    }

    @Test fun choosingAPortfolioNarrowsEverythingAndIsRemembered() = runTest(dispatcher) {
        remote.trades += Txn("X3", "MSFT", "buy", 1.0, 300.0, date = "2026-03-02", account = "TFSA")
        remote.trades[0] = remote.trades[0].copy(account = "TFSA")
        val vm = vm(); advanceUntilIdle()
        assertEquals(listOf("TFSA", NO_PORTFOLIO), vm.state.value.portfolios)
        vm.setPortfolio("TFSA"); advanceUntilIdle()
        val ui = vm.state.value
        assertEquals("TFSA", ui.portfolio)
        assertEquals(listOf("AAPL", "MSFT"), ui.holdings.map { it.symbol }.sorted())
        assertEquals(10 * 120 * 1.37 + 400 * 1.37, ui.totals!!.value, 1e-6)
        assertEquals(listOf("X3", "X1"), ui.trades.map { it.id }) // newest first
        assertEquals("TFSA", vm().also { advanceUntilIdle() }.state.value.portfolio)
        vm.setPortfolio(null); advanceUntilIdle()
        assertEquals(3, vm.state.value.trades.size)
    }

    @Test fun theChartHasTheGainEachDay() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        val last = vm.state.value.history.last()
        assertEquals((10 * 120 - 1000) * 1.37 + (2 * 150 - 200.0), last.gain, 1e-6)
    }

    @Test fun editingATradeSendsItAndReloads() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        vm.editTrade("X1", TxnInput("AAPL", "buy", 12.0, 100.0, 0.0, "2026-01-02", "TFSA")); advanceUntilIdle()
        assertEquals("X1" to TxnInput("AAPL", "buy", 12.0, 100.0, 0.0, "2026-01-02", "TFSA"), remote.edits.single())
        assertEquals(12.0, vm.state.value.trades.first { it.id == "X1" }.quantity, 1e-9)
        assertEquals("Trade saved", vm.state.value.message)
    }

    @Test fun aRefusedEditShowsTheWebsitesReason() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        remote.tradeError = "You held 2 shares of SHOP.TO on 2026-02-02."
        vm.editTrade("X2", TxnInput("SHOP.TO", "sell", 5.0, 100.0, 0.0, "2026-02-02")); advanceUntilIdle()
        assertEquals("You held 2 shares of SHOP.TO on 2026-02-02.", vm.state.value.message)
    }

    @Test fun editingATradeCanChangeItsTicker() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        vm.editTrade("X1", TxnInput("AAPL.NE", "buy", 10.0, 100.0, 0.0, "2026-01-02")); advanceUntilIdle()
        assertEquals("AAPL.NE", vm.state.value.trades.first { it.id == "X1" }.symbol)
    }

    @Test fun changingATickerMovesEveryTradeAndSaysHowMany() = runTest(dispatcher) {
        remote.trades += Txn("X9", "AAPL", "sell", 4.0, 120.0, date = "2026-03-02", account = "TFSA")
        val vm = vm(); advanceUntilIdle()
        vm.renameSymbol("AAPL", "AAPL.NE", null); advanceUntilIdle()
        assertEquals(listOf(Triple("AAPL", "AAPL.NE", null)), remote.renames)
        assertTrue(vm.state.value.trades.none { it.symbol == "AAPL" })
        assertEquals(2, vm.state.value.trades.count { it.symbol == "AAPL.NE" })
        assertEquals("Moved 2 trades to AAPL.NE", vm.state.value.message)
    }

    @Test fun changingATickerInOnePortfolioOnlyMovesThoseTrades() = runTest(dispatcher) {
        remote.trades += Txn("X9", "AAPL", "sell", 4.0, 120.0, date = "2026-03-02", account = "TFSA")
        val vm = vm(); advanceUntilIdle()
        vm.renameSymbol("AAPL", "AAPL.NE", "TFSA"); advanceUntilIdle()
        assertEquals(Triple("AAPL", "AAPL.NE", "TFSA"), remote.renames.single())
        assertEquals(listOf("X1"), vm.state.value.trades.filter { it.symbol == "AAPL" }.map { it.id })
        assertEquals("Moved 1 trade to AAPL.NE", vm.state.value.message)
    }

    @Test fun aRefusedTickerChangeShowsTheWebsitesReason() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        remote.tradeError = "No trades in ZZZ."
        vm.renameSymbol("ZZZ", "YYY", null); advanceUntilIdle()
        assertEquals("No trades in ZZZ.", vm.state.value.message)
    }

    @Test fun changingTheTickerOnAStocksPageMovesToTheNewOneWhenNothingIsLeft() = runTest(dispatcher) {
        remote.trades += Txn("X9", "AAPL", "buy", 4.0, 120.0, date = "2026-03-02", account = "TFSA")
        vm(); advanceUntilIdle()
        val d = StockDetailViewModel("AAPL", repo, env.session, { LocalDate.parse("2026-12-22") }); advanceUntilIdle()
        d.renameSymbol("AAPL.NE", "TFSA"); advanceUntilIdle()
        assertNull(d.state.value.renamedTo)
        assertEquals("Moved 1 trade to AAPL.NE", d.state.value.message)
        assertEquals(10.0, d.state.value.position!!.shares, 1e-9)
        d.renameSymbol("AAPL.NE", null); advanceUntilIdle()
        assertEquals("AAPL.NE", d.state.value.renamedTo)
        assertEquals(2, repo.overview.value!!.transactions.count { it.symbol == "AAPL.NE" })
    }

    @Test fun importPreviewsFirstThenAddsAndReloads() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        vm.previewImport("csv text"); advanceUntilIdle()
        assertEquals(2, vm.state.value.importing?.toAdd)
        assertEquals(listOf("csv text" to true), remote.imports)
        vm.confirmImport(); advanceUntilIdle()
        assertEquals("csv text" to false, remote.imports.last())
        assertEquals(null, vm.state.value.importing)
        assertEquals("Imported 2 trades", vm.state.value.message)
        assertEquals(listOf("TFSA", NO_PORTFOLIO), vm.state.value.portfolios)
    }
}
