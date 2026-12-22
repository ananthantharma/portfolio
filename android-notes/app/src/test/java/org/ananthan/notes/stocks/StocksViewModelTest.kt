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
}
