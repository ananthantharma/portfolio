package org.ananthan.notes.ui.notebook

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.FolderOpen
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.unit.dp
import org.ananthan.notes.ui.common.AddButton
import org.ananthan.notes.ui.common.EmptyState
import org.ananthan.notes.ui.common.Frame
import org.ananthan.notes.ui.common.FrameTop
import org.ananthan.notes.ui.common.ListRow
import org.ananthan.notes.ui.common.PageRow
import org.ananthan.notes.ui.common.RowBones
import org.ananthan.notes.ui.common.SectionLabel
import org.ananthan.notes.ui.common.StatusStrip
import org.ananthan.notes.ui.common.Tile
import org.ananthan.notes.ui.common.iconFor
import org.ananthan.notes.ui.common.parseHexColor

@Composable
fun NotebookScreen(
    ui: NotebookUi,
    onBack: () -> Unit,
    onRefresh: () -> Unit,
    onOpenSection: (String) -> Unit,
    onOpenPage: (String) -> Unit,
    onNewPage: () -> Unit,
) {
    val nb = ui.notebook
    val color = parseHexColor(nb?.color)
    val line = listOfNotNull(
        nb?.kind?.takeIf { it != "standard" }?.let { "${it.replaceFirstChar { c -> c.uppercase() }} notebook" },
        ui.sections.size.takeIf { it > 0 }?.let { if (it == 1) "1 section" else "$it sections" },
        ui.pages.size.takeIf { it > 0 }?.let { if (it == 1) "1 page" else "$it pages" },
    ).joinToString(" · ")
    NotesList(nb?.name ?: "Notebook", line, lead = nb?.let { { Tile(it.name, size = 32.dp, color = color, icon = iconFor(it.icon)) } }, onBack, ui.refreshing, onRefresh, ui.offline, onNewPage) {
        if (!ui.loaded && ui.sections.isEmpty() && ui.pages.isEmpty()) { item(key = "bones") { RowBones() }; return@NotesList }
        // People, vendors and projects are kept as sections: they get a round tile or their own letters
        val people = nb?.kind == "people"
        if (ui.sections.isNotEmpty()) {
            if (ui.pages.isNotEmpty()) item(key = "sections") { SectionLabel("Sections", count = ui.sections.size) }
            items(ui.sections, key = { "s-${it.id}" }) { s ->
                ListRow(s.name, lead = { Tile(s.name, color = parseHexColor(s.color) ?: color.takeIf { !people }, icon = iconFor(s.icon), round = people) }, onClick = { onOpenSection(s.id) },
                    end = { Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.outline) })
            }
        }
        if (ui.pages.isNotEmpty()) {
            if (ui.sections.isNotEmpty()) item(key = "pages") { SectionLabel("Pages", count = ui.pages.size) }
            items(ui.pages, key = { "p-${it.id}" }) { p -> PageRow(p, { onOpenPage(p.id) }) }
        }
        if (ui.loaded && ui.sections.isEmpty() && ui.pages.isEmpty()) item(key = "empty") { EmptyState(Icons.Outlined.FolderOpen, "This notebook is empty", "Tap the green button to write the first note.") }
    }
}

/** A notebook, a section or a list of pages: its name at the top, rows under it. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NotesList(title: String, line: String, lead: (@Composable () -> Unit)?, onBack: () -> Unit, refreshing: Boolean, onRefresh: () -> Unit, offline: Boolean, onNewPage: (() -> Unit)?, content: LazyListScope.() -> Unit) {
    Frame(top = { FrameTop(title, line = AnnotatedString(line), onBack = onBack, lead = lead) }, floating = { if (onNewPage != null) AddButton(Icons.Outlined.Add, "New page", onNewPage) }) { bottom ->
        PullToRefreshBox(isRefreshing = refreshing, onRefresh = onRefresh) {
            LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(top = 8.dp, bottom = bottom + if (onNewPage == null) 16.dp else 84.dp)) {
                if (offline) item(key = "offline") { StatusStrip(Icons.Outlined.CloudOff, "Offline — showing what's saved on this phone") }
                content()
            }
        }
    }
}
