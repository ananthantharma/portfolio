package org.ananthan.notes.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import org.ananthan.notes.AppContainer

/** Screens for page viewing, editing, new pages and settings. */
class AppScreens(private val c: AppContainer) {
    val extra = ExtraScreens(
        page = { id, _ -> Soon("Page $id") },
        edit = { _, _, _ -> Soon("Editor") },
        newPage = { _, _, _, _ -> Soon("New page") },
        settings = { Soon("Settings") },
        tasks = { Soon("Tasks") },
        activity = { Soon("Activity") },
    )
}

@Composable
private fun Soon(what: String) = Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text(what) }
