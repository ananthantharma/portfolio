package org.ananthan.notes.ui.section

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.Description
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import org.ananthan.notes.ui.common.EmptyState
import org.ananthan.notes.ui.common.GroupHeader
import org.ananthan.notes.ui.common.PageCard
import org.ananthan.notes.ui.common.PaintedHeaderScreen
import org.ananthan.notes.ui.common.RowPad
import org.ananthan.notes.ui.common.ShimmerCard
import org.ananthan.notes.ui.common.StatusChip
import org.ananthan.notes.ui.common.full
import org.ananthan.notes.ui.common.parseHexColor
import org.ananthan.notes.ui.common.wash
import org.ananthan.notes.ui.notebook.NewPageButton

@Composable
fun SectionScreen(ui: SectionUi, onBack: () -> Unit, onRefresh: () -> Unit, onOpenPage: (String) -> Unit, onNewPage: () -> Unit, notebookName: String? = null) {
    val id = ui.section?.id ?: "section"
    val tint = wash(parseHexColor(ui.section?.color), id)
    PaintedHeaderScreen(ui.section?.name ?: "Section", id, tint, onBack, ui.refreshing, onRefresh, subtitle = notebookName ?: "Section",
        floating = { NewPageButton(onNewPage) }) {
        if (ui.offline) full { Box(RowPad.padding(top = 12.dp)) { StatusChip(Icons.Outlined.CloudOff, "Offline — showing what's saved on this phone") } }
        if (!ui.loaded && ui.pages.isEmpty()) {
            repeat(4) { full { Box(RowPad) { ShimmerCard() } } }
            return@PaintedHeaderScreen
        }
        if (ui.pages.isNotEmpty()) full { GroupHeader("Pages", RowPad, description = if (ui.pages.size == 1) "One page." else "${ui.pages.size} pages.") }
        ui.pages.forEach { p -> full(key = p.id) { Box(RowPad) { PageCard(p, onClick = { onOpenPage(p.id) }, accent = tint) } } }
        if (ui.loaded && ui.pages.isEmpty()) full { EmptyState(Icons.Outlined.Description, "No pages yet", "Tap New page to start one.") }
    }
}
