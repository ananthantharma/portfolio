package org.ananthan.notes.ui.notebook

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.FolderOpen
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.ananthan.notes.ui.common.EmptyState
import org.ananthan.notes.ui.common.GroupHeader
import org.ananthan.notes.ui.common.PageCard
import org.ananthan.notes.ui.common.PaintedRow
import org.ananthan.notes.ui.common.RowGroup
import org.ananthan.notes.ui.common.PaintedHeaderScreen
import org.ananthan.notes.ui.common.RowPad
import org.ananthan.notes.ui.common.ShimmerCard
import org.ananthan.notes.ui.common.StatusChip
import org.ananthan.notes.ui.common.full
import org.ananthan.notes.ui.common.parseHexColor
import org.ananthan.notes.ui.common.wash

@Composable
fun NewPageButton(onClick: () -> Unit) = ExtendedFloatingActionButton(
    onClick = onClick,
    containerColor = MaterialTheme.colorScheme.primary, contentColor = MaterialTheme.colorScheme.onPrimary,
    shape = RoundedCornerShape(50),
    icon = { Icon(Icons.Outlined.Add, null) }, text = { Text("New page") },
)

@Composable
fun NotebookScreen(
    ui: NotebookUi,
    onBack: () -> Unit,
    onRefresh: () -> Unit,
    onOpenSection: (String) -> Unit,
    onOpenPage: (String) -> Unit,
    onNewPage: () -> Unit,
) {
    val id = ui.notebook?.id ?: "notebook"
    val tint = wash(parseHexColor(ui.notebook?.color), id)
    val kind = ui.notebook?.kind?.takeIf { it != "standard" }?.let { "$it notebook" } ?: "Notebook"
    PaintedHeaderScreen(ui.notebook?.name ?: "Notebook", id, tint, onBack, ui.refreshing, onRefresh, subtitle = kind,
        floating = { NewPageButton(onNewPage) }) {
        if (ui.offline) full { Box(RowPad.padding(top = 12.dp)) { StatusChip(Icons.Outlined.CloudOff, "Offline — showing what's saved on this phone") } }
        if (!ui.loaded && ui.sections.isEmpty() && ui.pages.isEmpty()) {
            repeat(3) { full { Box(RowPad) { ShimmerCard() } } }
            return@PaintedHeaderScreen
        }
        if (ui.sections.isNotEmpty()) {
            full { GroupHeader("Sections", RowPad, description = sectionsLine(ui.sections.size)) }
            full {
                RowGroup(ui.sections, RowPad) { s ->
                    PaintedRow(s.name, s.id, wash(parseHexColor(s.color) ?: parseHexColor(ui.notebook?.color), s.id), onClick = { onOpenSection(s.id) })
                }
            }
        }
        if (ui.pages.isNotEmpty()) {
            full { GroupHeader("Pages", RowPad, description = "Notes kept directly in this notebook.") }
            ui.pages.forEach { p -> full(key = p.id) { Box(RowPad) { PageCard(p, onClick = { onOpenPage(p.id) }, accent = tint) } } }
        }
        if (ui.loaded && ui.sections.isEmpty() && ui.pages.isEmpty()) {
            full { EmptyState(Icons.Outlined.FolderOpen, "This notebook is empty", "Tap New page to write the first note.") }
        }
    }
}

private fun sectionsLine(n: Int) = if (n == 1) "One section." else "$n sections."
