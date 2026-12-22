package org.ananthan.notes.stocks

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

/** Currency for totals (CAD, as on the website) and the chart range; kept across restarts. */
class StockPrefs(private val prefs: DataStore<Preferences>) {
    private val displayKey = stringPreferencesKey("stocks_display")
    private val rangeKey = stringPreferencesKey("stocks_range")
    val display: Flow<String> = prefs.data.map { it[displayKey] ?: "CAD" }
    val range: Flow<String> = prefs.data.map { it[rangeKey]?.takeIf { r -> r in RANGES } ?: "1Y" }
    suspend fun setDisplay(c: String) { prefs.edit { it[displayKey] = c } }
    suspend fun setRange(r: String) { prefs.edit { it[rangeKey] = r } }
}
