package org.ananthan.notes.stocks

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class FundamentalsTest {
    @Test fun onlyGroupsWithNumbersShow() {
        val g = fundGroups(mapOf("peTTM" to 28.4, "grossMargin" to 46.2))
        assertEquals(listOf("Valuation", "Profitability"), g.map { it.title })
        assertEquals(listOf("P/E, last 12 months"), g[0].rows.map { it.label })
    }

    @Test fun nonFiniteValuesAreDropped() = assertTrue(fundGroups(mapOf("peTTM" to Double.NaN)).isEmpty())

    @Test fun formatsLikeTheWebsite() {
        val row = { key: String -> FUND_GROUPS.flatMap { it.rows }.first { it.key == key } }
        assertEquals("28.4×", fundValue(28.43, row("peTTM"), "USD", "USD"))
        assertEquals("46.20%", fundValue(46.2, row("grossMargin"), "USD", "USD"))
        assertEquals("+8.10%", fundValue(8.1, row("revenueGrowthYoy"), "USD", "USD"))
        assertEquals("$3.5T", fundValue(3.5e12, row("marketCap"), "USD", "USD"))
        assertEquals("$6.42", fundValue(6.42, row("eps"), "USD", "USD"))
        assertEquals("1.6 days", fundValue(1.62, row("shortRatio"), "USD", "USD"))
        assertEquals("1.07", fundValue(1.07, row("currentRatio"), "USD", "USD"))
    }

    @Test fun tradeCurrencyForMarketCapCompanyCurrencyForTheRest() {
        val row = { key: String -> FUND_GROUPS.flatMap { it.rows }.first { it.key == key } }
        assertEquals("C$2.1B", fundValue(2.1e9, row("marketCap"), "CAD", "USD"))
        assertEquals("$900M", fundValue(9e8, row("totalCash"), "CAD", "USD"))
        assertEquals("12.5 EUR", fundValue(12.5, row("eps"), "USD", "EUR"))
    }

    @Test fun largeAmountsInOtherCurrenciesAreShortToo() {
        val row = { key: String -> FUND_GROUPS.flatMap { it.rows }.first { it.key == key } }
        assertEquals("28.26B EUR", fundValue(28.2629e9, row("totalCash"), "USD", "EUR"))
        assertEquals("−1.2T JPY", fundValue(-1.2e12, row("totalCash"), "USD", "JPY"))
        assertEquals("850,000 EUR", fundValue(850_000.0, row("totalCash"), "USD", "EUR"))
    }

    /** The table names its currency once, above it, so that four years fit beside each other. */
    @Test fun tableAmountsAreShortAndWithoutCurrency() {
        assertEquals("416.16B", tableAmount(416.161e9))
        assertEquals("−93.74B", tableAmount(-93.736e9))
        assertEquals("1.23T", tableAmount(1.23e12))
        assertEquals("41.3M", tableAmount(41.3e6))
        assertEquals("985,432", tableAmount(985_432.12))
        assertEquals("—", tableAmount(null))
        assertEquals("—", tableAmount(Double.NaN))
        assertEquals(listOf("US dollars", "Canadian dollars", "EUR"), listOf("USD", "CAD", "EUR").map(::currencyInWords))
    }

    @Test fun targetPlacesPriceAndAverageOnOneScale() {
        val t = targetView(PriceTarget(mean = 220.0, high = 260.0, low = 180.0, analysts = 40, rating = "buy"), 200.0)!!
        assertEquals(10.0, t.upside, 1e-9)
        assertEquals(0.25f, t.priceAt, 1e-6f)
        assertEquals(0.5f, t.meanAt, 1e-6f)
        assertEquals("Analyst price target, 40 analysts: Buy", t.heading)
    }

    @Test fun priceOutsideTheRangeWidensIt() {
        val t = targetView(PriceTarget(mean = 120.0, high = 130.0, low = 110.0), 150.0)!!
        assertEquals(1f, t.priceAt, 1e-6f)
        assertEquals(130.0, t.high, 0.0) // the label keeps the analysts' high, as on the website
    }

    @Test fun noTargetWithoutMeanOrPrice() {
        assertNull(targetView(PriceTarget(mean = null), 100.0))
        assertNull(targetView(PriceTarget(mean = 100.0), null))
    }

    @Test fun financialsNewestFirstWithGrowthAndMargin() {
        val years = listOf(FinancialYear("2021", revenue = 80.0), FinancialYear("2022", revenue = 90.0, netIncome = 9.0),
            FinancialYear("2023", revenue = 100.0, netIncome = 20.0), FinancialYear("2024", revenue = 110.0, netIncome = 22.0),
            FinancialYear("2025", revenue = 121.0, netIncome = 24.2))
        val t = financialsTable(years)
        assertEquals(listOf("2025", "2024", "2023", "2022"), t.years)
        assertEquals(listOf("Revenue", "Net income"), t.lines.map { it.first })
        assertEquals(10.0, t.growth[0]!!, 1e-9)
        assertEquals(100.0 / 9, t.growth[2]!!, 1e-9)
        assertNull(t.growth[3]) // the oldest shown year has nothing shown to compare with, as on the website
        assertEquals(20.0, t.margin[0]!!, 1e-9)
    }
}
