package org.ananthan.notes.ui.settings

import android.app.UiModeManager
import android.content.Context
import android.os.Build
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

/** Light, dark, or whatever the phone is set to. */
enum class Look(val label: String) {
    Phone("Phone"), Light("Light"), Dark("Dark");

    fun dark(phone: Boolean) = when (this) { Phone -> phone; Light -> false; Dark -> true }
}

/** Android draws the starting screen itself: it has to know when the app's look isn't the phone's (Android 12 and later). It remembers. */
fun Look.tellAndroid(app: Context) {
    if (Build.VERSION.SDK_INT >= 31) app.getSystemService(UiModeManager::class.java)?.setApplicationNightMode(when (this) {
        Look.Phone -> UiModeManager.MODE_NIGHT_AUTO
        Look.Light -> UiModeManager.MODE_NIGHT_NO
        Look.Dark -> UiModeManager.MODE_NIGHT_YES
    })
}

/** How large the words in notes are. */
enum class NoteSize(val label: String, val zoom: Int) { Small("Small", 90), Normal("Normal", 100), Large("Large", 115), Larger("Larger", 130) }

data class Appearance(val look: Look = Look.Phone, val size: NoteSize = NoteSize.Normal)

/** How you like the app to look; kept across restarts. */
class AppearancePrefs(private val prefs: DataStore<Preferences>) {
    private val lookKey = stringPreferencesKey("look")
    private val sizeKey = stringPreferencesKey("note_size")

    val flow: Flow<Appearance> = prefs.data.map { p ->
        Appearance(Look.entries.firstOrNull { it.name == p[lookKey] } ?: Look.Phone, NoteSize.entries.firstOrNull { it.name == p[sizeKey] } ?: NoteSize.Normal)
    }

    suspend fun setLook(look: Look) { prefs.edit { it[lookKey] = look.name } }
    suspend fun setSize(size: NoteSize) { prefs.edit { it[sizeKey] = size.name } }
}
