package org.ananthan.notes.stocks

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

/** Currency for totals (CAD, as on the website), the chart range, the portfolio shown and the chart kind; kept across restarts. */
class StockPrefs(private val prefs: DataStore<Preferences>) {
    private val displayKey = stringPreferencesKey("stocks_display")
    private val rangeKey = stringPreferencesKey("stocks_range")
    val display: Flow<String> = prefs.data.map { it[displayKey] ?: "CAD" }
    val range: Flow<String> = prefs.data.map { it[rangeKey]?.takeIf { r -> r in RANGES } ?: "1Y" }
    suspend fun setDisplay(c: String) { prefs.edit { it[displayKey] = c } }
    suspend fun setRange(r: String) { prefs.edit { it[rangeKey] = r } }

    private val portfolioKey = stringPreferencesKey("stocks_portfolio")
    private val chartKey = stringPreferencesKey("stocks_chart")
    /** The portfolio shown; null is all of them. */
    val portfolio: Flow<String?> = prefs.data.map { it[portfolioKey]?.takeIf { p -> p != ALL }?.removePrefix("=") }
    suspend fun setPortfolio(p: String?) { prefs.edit { it[portfolioKey] = if (p == null) ALL else "=$p" } }
    /** "gain" or "value". */
    val chart: Flow<String> = prefs.data.map { it[chartKey]?.takeIf { c -> c == "value" } ?: "gain" }
    suspend fun setChart(c: String) { prefs.edit { it[chartKey] = c } }
    private companion object { const val ALL = "*" }
}
