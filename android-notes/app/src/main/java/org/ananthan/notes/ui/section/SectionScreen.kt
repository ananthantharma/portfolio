package org.ananthan.notes.ui.section

import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Description
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import org.ananthan.notes.ui.common.EmptyState
import org.ananthan.notes.ui.common.PageRow
import org.ananthan.notes.ui.common.RowBones
import org.ananthan.notes.ui.common.Tile
import org.ananthan.notes.ui.common.iconFor
import org.ananthan.notes.ui.common.parseHexColor
import org.ananthan.notes.ui.notebook.NotesList

@Composable
fun SectionScreen(ui: SectionUi, onBack: () -> Unit, onRefresh: () -> Unit, onOpenPage: (String) -> Unit, onNewPage: () -> Unit, notebookName: String? = null) {
    val s = ui.section
    val line = listOfNotNull(notebookName, ui.pages.size.takeIf { it > 0 }?.let { if (it == 1) "1 page" else "$it pages" }).joinToString(" · ")
    NotesList(s?.name ?: "Section", line, lead = s?.let { { Tile(it.name, size = 32.dp, color = parseHexColor(it.color), icon = iconFor(it.icon)) } }, onBack, ui.refreshing, onRefresh, ui.offline, onNewPage) {
        if (!ui.loaded && ui.pages.isEmpty()) { item(key = "bones") { RowBones() }; return@NotesList }
        items(ui.pages, key = { it.id }) { p -> PageRow(p, { onOpenPage(p.id) }) }
        if (ui.loaded && ui.pages.isEmpty()) item(key = "empty") { EmptyState(Icons.Outlined.Description, "No pages yet", "Tap the green button to start one.") }
    }
}
