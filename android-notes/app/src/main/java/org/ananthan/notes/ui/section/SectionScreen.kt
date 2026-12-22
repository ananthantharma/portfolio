package org.ananthan.notes.ui.section

import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CloudOff
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import org.ananthan.notes.ui.common.CollapsingListScreen
import org.ananthan.notes.ui.common.EmptyState
import org.ananthan.notes.ui.common.PageCard
import org.ananthan.notes.ui.common.ShimmerCard
import org.ananthan.notes.ui.common.StatusChip
import org.ananthan.notes.ui.common.accentFor
import org.ananthan.notes.ui.common.parseHexColor

@Composable
fun SectionScreen(ui: SectionUi, onBack: () -> Unit, onRefresh: () -> Unit, onOpenPage: (String) -> Unit, onNewPage: () -> Unit) {
    val accent = parseHexColor(ui.section?.color) ?: accentFor(ui.section?.id ?: "")
    CollapsingListScreen(
        title = ui.section?.name ?: "Section",
        accent = accent,
        onBack = onBack,
        refreshing = ui.refreshing,
        onRefresh = onRefresh,
        floating = { ExtendedFloatingActionButton(containerColor = androidx.compose.material3.MaterialTheme.colorScheme.primary, contentColor = androidx.compose.material3.MaterialTheme.colorScheme.onPrimary, onClick = onNewPage, icon = { Icon(Icons.Rounded.Add, null) }, text = { Text("New page") }) },
    ) {
        if (ui.offline) item { StatusChip(Icons.Rounded.CloudOff, "Offline — showing what's saved on this phone") }
        if (!ui.loaded && ui.pages.isEmpty()) {
            items(5) { ShimmerCard() }
            return@CollapsingListScreen
        }
        items(ui.pages, key = { it.id }) { PageCard(it, onClick = { onOpenPage(it.id) }, accent = accent) }
        if (ui.loaded && ui.pages.isEmpty()) item { EmptyState(Icons.Rounded.Description, "No pages yet", "Tap New page to start one.") }
    }
}
