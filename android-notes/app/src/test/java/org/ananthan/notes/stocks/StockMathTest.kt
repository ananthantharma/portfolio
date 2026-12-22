package org.ananthan.notes.stocks

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.LocalDate

class StockMathTest {
    private fun t(type: String, q: Double, p: Double, date: String, fees: Double = 0.0, sym: String = "AAPL") =
        Txn(id = date + type, symbol = sym, type = type, quantity = q, price = p, fees = fees, date = date)
    private val quote = Quote(c = 120.0, d = 2.0, dp = 1.69, pc = 118.0)

    @Test fun averageCostSaleRealisesGainAndKeepsAverage() {
        val p = position(listOf(
            t("buy", 10.0, 100.0, "2026-01-02", fees = 10.0), // cost 1010
            t("buy", 10.0, 110.0, "2026-02-02"),              // cost 2110, avg 105.5
            t("sell", 5.0, 130.0, "2026-03-02", fees = 5.0),  // realised 5*130-5-5*105.5 = 117.5
        ), quote)
        assertEquals(15.0, p.shares, 1e-9)
        assertEquals(1582.5, p.cost, 1e-9)
        assertEquals(105.5, p.avgCost, 1e-9)
        assertEquals(1800.0, p.value, 1e-9)
        assertEquals(217.5, p.gain, 1e-9)
        assertEquals(117.5, p.realized, 1e-9)
        assertEquals(30.0, p.dayChange, 1e-9)
        assertEquals("2026-01-02", p.firstBought)
    }

    @Test fun dividendsSplitsAndSellingEverything() {
        val p = position(listOf(
            t("buy", 10.0, 50.0, "2026-01-02"),
            t("split", 2.0, 0.0, "2026-02-01"),
            t("dividend", 0.0, 40.0, "2026-03-01", fees = 4.0),
        ), quote)
        assertEquals(20.0, p.shares, 1e-9)
        assertEquals(25.0, p.avgCost, 1e-9)
        assertEquals(36.0, p.dividends, 1e-9)
        val gone = position(listOf(t("buy", 3.0, 10.0, "2026-01-02"), t("sell", 5.0, 12.0, "2026-01-03")), quote)
        assertEquals(0.0, gone.shares, 1e-9) // can't sell more than held
        assertEquals(0.0, gone.cost, 1e-9)
        assertEquals(6.0, gone.realized, 1e-9)
        assertEquals(0.0, gone.gain, 1e-9)
    }

    @Test fun sameDayBuyCountsBeforeSellAndUpToIgnoresLater() {
        val list = listOf(t("sell", 2.0, 20.0, "2026-01-02"), t("buy", 2.0, 10.0, "2026-01-02"), t("buy", 1.0, 10.0, "2026-05-01"))
        assertEquals(1.0, position(list, quote).shares, 1e-9)
        assertEquals(0.0, position(list, quote, upTo = "2026-04-30").shares, 1e-9)
        assertEquals(20.0, position(list, quote, upTo = "2026-04-30").realized, 1e-9)
    }

    @Test fun totalsDayPercentIsAgainstYesterdaysValue() {
        val a = position(listOf(t("buy", 10.0, 100.0, "2026-01-02")), quote)           // value 1200, day +20
        val b = position(listOf(t("buy", 10.0, 50.0, "2026-01-02", sym = "X")), Quote(c = 40.0, d = -1.0))  // value 400, day -10
        val s = totals(listOf(a, b))
        assertEquals(1600.0, s.value, 1e-9)
        assertEquals(10.0, s.dayChange, 1e-9)
        assertEquals(10.0 / 1590.0 * 100, s.dayChangePct, 1e-9)
        assertEquals(1500.0, s.cost, 1e-9)
        assertEquals(100.0 / 1500.0 * 100, s.gainPct, 1e-9)
    }

    @Test fun historyUsesLastCloseOnOrBeforeEachDayFromFirstBuy() {
        val txns = listOf(t("buy", 2.0, 10.0, "2026-01-03"), t("buy", 1.0, 5.0, "2026-01-04", sym = "X"))
        val closes = mapOf(
            "AAPL" to listOf(Close("2026-01-02", 9.0), Close("2026-01-03", 11.0), Close("2026-01-05", 12.0)),
            "X" to listOf(Close("2026-01-04", 6.0)),
        )
        val h = portfolioHistory(txns, closes)
        assertEquals(listOf("2026-01-03", "2026-01-04", "2026-01-05"), h.map { it.date })
        assertEquals(listOf(22.0, 28.0, 30.0), h.map { it.value })
        assertEquals(listOf(20.0, 25.0, 25.0), h.map { it.cost })
        assertEquals(emptyList<HistoryPoint>(), portfolioHistory(emptyList(), closes))
    }

    @Test fun rangesAndCurrency() {
        val now = LocalDate.of(2026, 12, 22)
        assertEquals("2026-12-15", rangeStart("1W", now))
        assertEquals("2026-09-22", rangeStart("3M", now))
        assertEquals("2026-01-01", rangeStart("YTD", now))
        assertNull(rangeStart("All", now))
        assertEquals("CAD", currencyOf("SHOP.TO"))
        assertEquals("USD", currencyOf("AAPL"))
        assertEquals(1.37, fxFactor("USD", "CAD", 1.37), 1e-12)
        assertEquals(1 / 1.37, fxFactor("CAD", "USD", 1.37), 1e-12)
        assertEquals(1.0, fxFactor("USD", "CAD", 0.0), 1e-12)
    }

    @Test fun moneyAndPercentText() {
        assertEquals("$1,234.50", money(1234.5))
        assertEquals("+C$12.00", money(12.0, sign = true, currency = "CAD"))
        assertEquals("−$3.10", money(-3.1, sign = true))
        assertEquals("$2.5T", money(2.5e12, compact = true))
        assertEquals("$41.27M", money(41.27e6, compact = true))
        assertEquals("+1.69%", pct(1.6942))
        assertEquals("−0.50%", pct(-0.5))
        assertEquals("—", pct(null))
    }
}
