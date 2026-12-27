package org.ananthan.notes.ui.search

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.SearchOff
import androidx.compose.material.icons.outlined.TravelExplore
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.unit.dp
import org.ananthan.notes.ui.common.EmptyState
import org.ananthan.notes.ui.common.Frame
import org.ananthan.notes.ui.common.PageRow
import org.ananthan.notes.ui.common.SectionLabel
import org.ananthan.notes.ui.common.StatusStrip
import org.ananthan.notes.ui.tasks.SearchTop

@Composable
fun SearchScreen(ui: SearchUi, onQuery: (String) -> Unit, onBack: () -> Unit, onOpenPage: (String) -> Unit) {
    val keyboard = LocalSoftwareKeyboardController.current
    Frame(top = { SearchTop(ui.query, onQuery, "Search all notes", onBack) }) { bottom ->
        // One thin line at the top while the website is asked; the list below stays where it is
        if (ui.searching) LinearProgressIndicator(Modifier.fillMaxWidth().height(2.dp), trackColor = Color.Transparent)
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(top = 8.dp, bottom = bottom + 16.dp)) {
            if (ui.offlineResults && ui.searched) item(key = "offline") { StatusStrip(Icons.Outlined.CloudOff, "Offline — searching notes saved on this phone") }
            if (ui.searched && ui.results.isNotEmpty()) item(key = "count") { SectionLabel(if (ui.results.size == 1) "1 note" else "${ui.results.size} notes") }
            items(ui.results, key = { it.id }) { PageRow(it, { keyboard?.hide(); onOpenPage(it.id) }) }
            if (ui.searched && ui.results.isEmpty() && !ui.searching) item(key = "none") { EmptyState(Icons.Outlined.SearchOff, "Nothing found", "No note matches “${ui.query.trim()}”.") }
            if (ui.query.isBlank()) item(key = "start") { EmptyState(Icons.Outlined.TravelExplore, "Search everything", "Titles and words inside every notebook.") }
        }
    }
}
