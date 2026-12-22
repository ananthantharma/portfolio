package org.ananthan.notes.ui.notebook

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.FolderOpen
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import org.ananthan.notes.data.SectionEntity
import org.ananthan.notes.ui.common.CollapsingListScreen
import org.ananthan.notes.ui.common.EmptyState
import org.ananthan.notes.ui.common.GroupHeader
import org.ananthan.notes.ui.common.PageCard
import org.ananthan.notes.ui.common.ShimmerCard
import org.ananthan.notes.ui.common.StatusChip
import org.ananthan.notes.ui.common.accentFor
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
    val accent = parseHexColor(ui.notebook?.color) ?: accentFor(ui.notebook?.id ?: "")
    CollapsingListScreen(
        title = ui.notebook?.name ?: "Notebook",
        accent = accent,
        onBack = onBack,
        refreshing = ui.refreshing,
        onRefresh = onRefresh,
        floating = { ExtendedFloatingActionButton(containerColor = androidx.compose.material3.MaterialTheme.colorScheme.primary, contentColor = androidx.compose.material3.MaterialTheme.colorScheme.onPrimary, onClick = onNewPage, icon = { Icon(Icons.Rounded.Add, null) }, text = { Text("New page") }) },
    ) {
        if (ui.offline) item { StatusChip(Icons.Rounded.FolderOpen, "Offline — showing what's saved on this phone") }
        if (!ui.loaded && ui.sections.isEmpty() && ui.pages.isEmpty()) {
            items(4) { ShimmerCard() }
            return@CollapsingListScreen
        }
        if (ui.sections.isNotEmpty()) {
            item { GroupHeader("Sections") }
            items(ui.sections, key = { it.id }) { SectionRow(it, accent) { onOpenSection(it.id) } }
        }
        if (ui.pages.isNotEmpty()) {
            item { GroupHeader("Pages") }
            items(ui.pages, key = { it.id }) { PageCard(it, onClick = { onOpenPage(it.id) }, accent = accent) }
        }
        if (ui.loaded && ui.sections.isEmpty() && ui.pages.isEmpty()) {
            item { EmptyState(Icons.Rounded.FolderOpen, "This notebook is empty", "Tap New page to write the first note.") }
        }
    }
}

@Composable
fun SectionRow(section: SectionEntity, fallback: Color, onClick: () -> Unit) {
    val color = parseHexColor(section.color) ?: fallback
    Surface(onClick = onClick, shape = RoundedCornerShape(18.dp), color = MaterialTheme.colorScheme.surfaceContainerLow, modifier = Modifier.fillMaxWidth()) {
        Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(40.dp).clip(RoundedCornerShape(12.dp)).background(color.copy(alpha = 0.18f)), contentAlignment = Alignment.Center) {
                Icon(iconFor(section.icon), null, tint = color, modifier = Modifier.size(22.dp))
            }
            Spacer(Modifier.width(14.dp))
            Text(section.name, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
            Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, null, tint = MaterialTheme.colorScheme.outline)
        }
    }
}
