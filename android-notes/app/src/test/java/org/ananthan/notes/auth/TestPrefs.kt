package org.ananthan.notes.auth

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.datastore.preferences.core.Preferences
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import java.io.File
import java.nio.file.Files

/** A DataStore in a fresh temp file; pass the same file to reopen it. */
fun testPrefs(file: File = Files.createTempDirectory("prefs").resolve("t.preferences_pb").toFile(), scope: CoroutineScope = CoroutineScope(SupervisorJob())): Pair<DataStore<Preferences>, File> =
    PreferenceDataStoreFactory.create(scope = scope) { file } to file

