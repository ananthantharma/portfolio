package org.ananthan.notes.stocks

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PortfolioMathTest {
    private fun t(type: String, q: Double, p: Double, date: String, fees: Double = 0.0, sym: String = "ACME.TO", account: String = "", id: String = "$type$date$account") =
        Txn(id, sym, type, q, p, fees, date, account)
    private fun close(d: String, c: Double) = Close(d, c)

    @Test fun gainOverTimeCountsWhatsHeldPlusWhatWasSold() {
        val txns = listOf(t("buy", 10.0, 10.0, "2024-01-02"), t("sell", 10.0, 15.0, "2024-01-04"))
        val closes = mapOf("ACME.TO" to listOf(close("2024-01-02", 10.0), close("2024-01-03", 12.0), close("2024-01-04", 15.0), close("2024-01-05", 9.0)))
        val h = portfolioHistory(txns, closes)
        assertEquals(listOf("2024-01-02", "2024-01-03", "2024-01-04", "2024-01-05"), h.map { it.date })
        assertEquals(listOf(0.0, 20.0, 50.0, 50.0), h.map { it.gain })
        assertEquals(0.0, h.last().value, 1e-9) // nothing held after the sale; the gain stays
    }

    @Test fun gainIncludesFeesAndDividends() {
        val txns = listOf(t("buy", 10.0, 10.0, "2024-01-02", fees = 5.0), t("dividend", 0.0, 3.0, "2024-01-03"))
        val h = portfolioHistory(txns, mapOf("ACME.TO" to listOf(close("2024-01-02", 10.0), close("2024-01-03", 10.0))))
        assertEquals(listOf(-5.0, -2.0), h.map { it.gain })
    }

    @Test fun gainIsConvertedToTheDisplayCurrency() {
        val txns = listOf(t("buy", 1.0, 100.0, "2024-01-02", sym = "ADBE"))
        val h = portfolioHistory(txns, mapOf("ADBE" to listOf(close("2024-01-02", 100.0), close("2024-01-03", 110.0))), convert = { 1.5 })
        assertEquals(15.0, h.last().gain, 1e-9)
    }

    @Test fun portfoliosAreListedFullestFirstWithUnnamedLast() {
        val txns = listOf(t("buy", 1.0, 1.0, "2024-01-01", account = "TFSA", id = "1"), t("buy", 1.0, 1.0, "2024-01-02", account = "TFSA", id = "2"),
            t("buy", 1.0, 1.0, "2024-01-03", account = "Combined", id = "3"), t("buy", 1.0, 1.0, "2024-01-04", account = "", id = "4"))
        assertEquals(listOf("TFSA", "Combined", NO_PORTFOLIO), portfolioNames(txns))
        assertEquals(listOf("3"), inPortfolio(txns, "Combined").map { it.id })
        assertEquals(4, inPortfolio(txns, null).size)
        assertEquals(listOf("4"), inPortfolio(txns, NO_PORTFOLIO).map { it.id })
    }

    @Test fun aSaleShowsWhatItRealisedAgainstTheAverageCostInItsOwnPortfolio() {
        val all = listOf(
            t("buy", 10.0, 10.0, "2024-01-02", account = "TFSA"), t("buy", 10.0, 20.0, "2024-01-03", account = "TFSA"),
            t("buy", 100.0, 1.0, "2024-01-03", account = "Other"),
            t("sell", 5.0, 25.0, "2024-02-01", fees = 5.0, account = "TFSA"),
        )
        val info = tradeInfo(all.last(), all, Quote(c = 30.0))
        assertEquals(120.0, info.amount, 1e-9)        // 5 × 25 − 5
        assertEquals(15.0, info.avgCostBefore!!, 1e-9) // (100 + 200) / 20, not counting Other
        assertEquals(45.0, info.realized!!, 1e-9)       // 120 − 5 × 15
        assertEquals(15.0, info.sharesAfter, 1e-9)
    }

    @Test fun aBuyShowsItsCostAndWhatThoseSharesAreWorthNow() {
        val buy = t("buy", 10.0, 10.0, "2024-01-02", fees = 10.0)
        val info = tradeInfo(buy, listOf(buy), Quote(c = 13.0))
        assertEquals(110.0, info.amount, 1e-9)
        assertEquals(130.0, info.worthNow!!, 1e-9)
        assertEquals(20.0, info.sinceBought!!, 1e-9)
        assertNull(info.realized)
        assertEquals(10.0, info.sharesAfter, 1e-9)
    }
}
