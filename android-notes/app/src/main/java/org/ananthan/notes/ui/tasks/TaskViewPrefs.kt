package org.ananthan.notes.ui.tasks

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringSetPreferencesKey
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import org.ananthan.notes.tasks.DONE

/** How you left the task list (which groups are folded, which the filter shows); kept across restarts. */
class TaskViewPrefs(private val prefs: DataStore<Preferences>) {
    private val collapsedKey = stringSetPreferencesKey("tasks_collapsed")
    private val shownKey = stringSetPreferencesKey("tasks_shown")

    /** Folded headings; Done starts folded. */
    val collapsed: Flow<Set<String>> = prefs.data.map { it[collapsedKey] ?: setOf(DONE) }
    /** Headings the filter shows; empty means all. */
    val shown: Flow<Set<String>> = prefs.data.map { it[shownKey] ?: emptySet() }

    suspend fun setCollapsed(keys: Set<String>) { prefs.edit { it[collapsedKey] = keys } }
    suspend fun setShown(keys: Set<String>) { prefs.edit { it[shownKey] = keys } }
}
