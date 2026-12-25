package org.ananthan.notes.ui.home

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyGridScope
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Cake
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.LibraryBooks
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import org.ananthan.notes.auth.SessionState
import org.ananthan.notes.data.NotebookEntity
import org.ananthan.notes.data.PageEntity
import org.ananthan.notes.ui.common.EmptyState
import org.ananthan.notes.ui.common.GroupHeader
import org.ananthan.notes.ui.common.PaintedRow
import org.ananthan.notes.ui.common.RowGroup
import org.ananthan.notes.ui.common.StatusBanners
import org.ananthan.notes.ui.common.friendlyDate
import org.ananthan.notes.ui.common.greeting
import org.ananthan.notes.ui.common.parseHexColor
import org.ananthan.notes.ui.common.wash
import org.ananthan.notes.ui.theme.Paper
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter

data class HomeActions(
    val onSearch: () -> Unit = {},
    val onOpenPage: (String) -> Unit = {},
    val onOpenNotebook: (String) -> Unit = {},
    val onQuickNote: () -> Unit = {},
    val onSettings: () -> Unit = {},
    val onSignIn: () -> Unit = {},
    val onRefresh: () -> Unit = {},
    val onStarred: () -> Unit = {},
    val onFlagged: () -> Unit = {},
    val onGreetings: () -> Unit = {},
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(ui: HomeUi, actions: HomeActions) {
    Scaffold(
        floatingActionButton = {
            ExtendedFloatingActionButton(
                onClick = actions.onQuickNote,
                containerColor = MaterialTheme.colorScheme.primary, contentColor = MaterialTheme.colorScheme.onPrimary,
                shape = RoundedCornerShape(50),
                icon = { Icon(Icons.Outlined.Edit, null) }, text = { Text("Quick note") },
            )
        },
    ) { padding ->
        PullToRefreshBox(isRefreshing = ui.refreshing, onRefresh = actions.onRefresh, modifier = Modifier.padding(padding)) {
            LazyVerticalGrid(
                columns = GridCells.Adaptive(100.dp),
                contentPadding = PaddingValues(start = 22.dp, end = 22.dp, bottom = 110.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
                modifier = Modifier.fillMaxSize(),
            ) {
                full { Header(ui, actions) }
                full { StatusBanners(ui.session == SessionState.Expired, ui.offline, ui.pending, actions.onSignIn, Modifier.padding(top = 4.dp)) }
                full { GroupHeader("Notebooks", description = "Everything you keep on ananthan.org.") }
                if (ui.notebooks.isEmpty() && ui.loaded) {
                    full { EmptyState(Icons.Outlined.LibraryBooks, "No notebooks yet", "Notebooks you make on the website show up here.") }
                }
                if (ui.notebooks.isNotEmpty()) full {
                    RowGroup(ui.notebooks) { nb ->
                        PaintedRow(nb.name, nb.id, wash(parseHexColor(nb.color), nb.id), onClick = { actions.onOpenNotebook(nb.id) }, subtitle = notebookMeta(nb))
                    }
                }
                if (ui.recent.isNotEmpty()) {
                    full { GroupHeader("Recent", description = "Pick up where you left off.") }
                    full { PageCarousel(ui.recent, actions.onOpenPage, ui.notebooks) }
                }
                full {
                    Row(Modifier.padding(top = 18.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        ShortcutTile("Starred", ui.starred.size, Icons.Outlined.StarOutline, Paper.Sand, actions.onStarred, Modifier.weight(1f))
                        ShortcutTile("Flagged", ui.flagged.size, Icons.Outlined.Flag, Paper.Coral, actions.onFlagged, Modifier.weight(1f))
                    }
                }
                full { GreetingsTile(actions.onGreetings) }
            }
        }
    }
}

private fun notebookMeta(nb: NotebookEntity): String? = listOfNotNull(
    nb.kind?.takeIf { it != "standard" },
    nb.flaggedCount.takeIf { it > 0 }?.let { "$it flagged" },
    nb.importantCount.takeIf { it > 0 }?.let { "$it important" },
).joinToString(" · ").ifEmpty { null }

private fun LazyGridScope.full(content: @Composable () -> Unit) = item(span = { GridItemSpan(maxLineSpan) }) { content() }

@Composable
private fun Header(ui: HomeUi, actions: HomeActions) {
    val now = remember { LocalDateTime.now() }
    Column(Modifier.statusBarsPadding().padding(top = 20.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(now.format(DateTimeFormatter.ofPattern("EEEE, d MMMM")).uppercase(), style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.primary)
                Spacer(Modifier.height(2.dp))
                Text(greeting(now.hour), style = MaterialTheme.typography.headlineLarge)
            }
            Surface(onClick = actions.onSettings, shape = CircleShape, color = MaterialTheme.colorScheme.surfaceContainerLowest,
                border = BorderStroke(1.5.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.6f)), modifier = Modifier.size(44.dp)) {
                Box(contentAlignment = Alignment.Center) {
                    Text((ui.account?.firstOrNull() ?: 'A').uppercase(), style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary)
                }
            }
        }
        Spacer(Modifier.height(18.dp))
        Surface(
            onClick = actions.onSearch,
            shape = RoundedCornerShape(50),
            color = MaterialTheme.colorScheme.surfaceContainerLowest,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
            modifier = Modifier.fillMaxWidth().height(50.dp),
        ) {
            Row(Modifier.padding(horizontal = 18.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Outlined.Search, null, tint = MaterialTheme.colorScheme.outline)
                Spacer(Modifier.width(12.dp))
                Text("Search notes", style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.outline)
            }
        }
    }
}

@Composable
private fun PageCarousel(pages: List<PageEntity>, onOpen: (String) -> Unit, notebooks: List<NotebookEntity>) {
    LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        items(pages, key = { it.id }) { p ->
            val nbId = p.notebookId
            val accent = wash(parseHexColor(notebooks.firstOrNull { it.id == nbId }?.color), p.sectionId ?: nbId ?: p.id)
            Surface(
                onClick = { onOpen(p.id) },
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.surfaceContainerLowest,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)),
                modifier = Modifier.width(210.dp).height(140.dp),
            ) {
                Column(Modifier.padding(16.dp)) {
                    Box(Modifier.size(width = 24.dp, height = 3.dp).background(accent, RoundedCornerShape(2.dp)))
                    Spacer(Modifier.height(12.dp))
                    Text(p.title.ifBlank { "Untitled" }, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Normal, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    Spacer(Modifier.height(4.dp))
                    Text(p.preview, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                    Text(friendlyDate(p.updatedAt).uppercase(), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.outline)
                }
            }
        }
    }
}


@Composable
private fun GreetingsTile(onClick: () -> Unit) {
    Surface(onClick = onClick, shape = RoundedCornerShape(16.dp), color = MaterialTheme.colorScheme.surfaceContainerLowest,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)), modifier = Modifier.fillMaxWidth()) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Outlined.Cake, null, tint = Paper.Sage, modifier = Modifier.size(22.dp))
            Spacer(Modifier.width(12.dp))
            Column {
                Text("GREETINGS", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text("Birthday and holiday messages", style = MaterialTheme.typography.bodyMedium)
            }
        }
    }
}

@Composable
private fun ShortcutTile(label: String, count: Int, icon: ImageVector, tint: Color, onClick: () -> Unit, modifier: Modifier) {
    Surface(onClick = onClick, shape = RoundedCornerShape(16.dp), color = MaterialTheme.colorScheme.surfaceContainerLowest,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)), modifier = modifier) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon, null, tint = tint, modifier = Modifier.size(22.dp))
            Spacer(Modifier.width(12.dp))
            Column {
                Text(label.uppercase(), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text("$count", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.ExtraLight)
            }
        }
    }
}
