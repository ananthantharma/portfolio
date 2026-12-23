package org.ananthan.notes.shots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.ananthan.notes.stocks.FinancialYear
import org.ananthan.notes.stocks.PriceTarget
import org.ananthan.notes.ui.stocks.Fundamentals
import org.junit.Test
import org.robolectric.annotation.Config

@Config(qualifiers = "w411dp-h1600dp-xxhdpi", sdk = [35])
class FundamentalsShots : ScreenShots() {
    private val fund = mapOf("marketCap" to 3.42e12, "enterpriseValue" to 3.47e12, "peTTM" to 34.6, "forwardPE" to 29.8, "peg" to 2.4, "ps" to 8.9,
        "pb" to 52.1, "pfcf" to 31.2, "evRevenue" to 9.0, "evEbitda" to 25.7, "grossMargin" to 46.2, "operatingMargin" to 31.5, "netMargin" to 24.3,
        "roe" to 157.4, "roa" to 28.1, "roi" to 60.2, "revenueGrowthYoy" to 6.1, "revenueGrowth3Y" to 2.3, "epsGrowthYoy" to -2.1,
        "currentRatio" to 0.87, "debtToEquity" to 1.45, "totalCash" to 6.5e10, "totalDebt" to 1.01e11, "eps" to 6.42, "forwardEps" to 7.45,
        "dividendYield" to 0.44, "dividendPerShare" to 1.0, "payoutRatio" to 15.5, "beta" to 1.21, "institutions" to 61.8, "shortRatio" to 2.3)
    private val years = listOf(FinancialYear("2022", 3.94e11, 1.70e11, 1.19e11, 9.98e10), FinancialYear("2023", 3.83e11, 1.69e11, 1.14e11, 9.70e10),
        FinancialYear("2024", 3.91e11, 1.81e11, 1.23e11, 9.37e10), FinancialYear("2025", 4.16e11, 1.95e11, 1.33e11, 1.12e11, 1.44e11, 1.09e11, 1.22e11))

    @androidx.compose.runtime.Composable
    private fun page() = androidx.compose.material3.Surface(color = MaterialTheme.colorScheme.background) {
        Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).verticalScroll(rememberScrollState()).padding(20.dp)) {
            Text("Fundamentals", style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(bottom = 8.dp))
            Fundamentals(fund, years, PriceTarget(252.0, 300.0, 184.0, 41, "buy"), 229.5, "USD", "USD")
        }
    }
    @Test fun fundamentals() = shot("fundamentals") { page() }
    @Test fun fundamentalsDark() = shot("fundamentals-dark", dark = true) { page() }
}
