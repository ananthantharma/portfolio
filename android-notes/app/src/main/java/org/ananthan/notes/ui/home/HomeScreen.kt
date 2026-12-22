package org.ananthan.notes.ui.home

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
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Flag
import androidx.compose.material.icons.rounded.LibraryBooks
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import org.ananthan.notes.auth.SessionState
import org.ananthan.notes.data.NotebookEntity
import org.ananthan.notes.data.PageEntity
import org.ananthan.notes.ui.common.EmptyState
import org.ananthan.notes.ui.common.GroupHeader
import org.ananthan.notes.ui.common.StatusBanners
import org.ananthan.notes.ui.common.accentFor
import org.ananthan.notes.ui.common.friendlyDate
import org.ananthan.notes.ui.common.greeting
import org.ananthan.notes.ui.common.iconFor
import org.ananthan.notes.ui.common.parseHexColor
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
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(ui: HomeUi, actions: HomeActions) {
    Scaffold(
        floatingActionButton = {
            ExtendedFloatingActionButton(containerColor = androidx.compose.material3.MaterialTheme.colorScheme.primary, contentColor = androidx.compose.material3.MaterialTheme.colorScheme.onPrimary, onClick = actions.onQuickNote, icon = { Icon(Icons.Rounded.Edit, null) }, text = { Text("Quick note") })
        },
    ) { padding ->
        PullToRefreshBox(isRefreshing = ui.refreshing, onRefresh = actions.onRefresh, modifier = Modifier.padding(padding)) {
            LazyVerticalGrid(
                columns = GridCells.Adaptive(160.dp),
                contentPadding = PaddingValues(start = 20.dp, end = 20.dp, bottom = 120.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
                modifier = Modifier.fillMaxSize(),
            ) {
                full { Header(ui, actions) }
                full {
                    StatusBanners(ui.session == SessionState.Expired, ui.offline, ui.pending, actions.onSignIn, Modifier.padding(top = 4.dp))
                }
                if (ui.recent.isNotEmpty()) {
                    full { GroupHeader("Recent") }
                    full { PageCarousel(ui.recent, actions.onOpenPage, ui.notebooks) }
                }
                if (ui.starred.isNotEmpty() || ui.flagged.isNotEmpty()) {
                    full {
                        Row(Modifier.padding(top = 16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            ShortcutTile("Starred", ui.starred.size, Icons.Rounded.Star, Color(0xFFF59E0B), actions.onStarred, Modifier.weight(1f))
                            ShortcutTile("Flagged", ui.flagged.size, Icons.Rounded.Flag, Color(0xFFEF4444), actions.onFlagged, Modifier.weight(1f))
                        }
                    }
                }
                full { GroupHeader("Notebooks") }
                if (ui.notebooks.isEmpty() && ui.loaded) {
                    full { EmptyState(Icons.Rounded.LibraryBooks, "No notebooks yet", "Notebooks you make on ananthan.org show up here.") }
                }
                items(ui.notebooks, key = { it.id }) { NotebookCard(it) { actions.onOpenNotebook(it.id) } }
            }
        }
    }
}

private fun LazyGridScope.full(content: @Composable () -> Unit) = item(span = { GridItemSpan(maxLineSpan) }) { content() }

@Composable
private fun Header(ui: HomeUi, actions: HomeActions) {
    val now = remember { LocalDateTime.now() }
    Column(Modifier.statusBarsPadding().padding(top = 16.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(now.format(DateTimeFormatter.ofPattern("EEEE, d MMMM")).uppercase(), style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.primary)
                Text(greeting(now.hour), style = MaterialTheme.typography.headlineLarge)
            }
            Avatar(ui.account, actions.onSettings)
        }
        Spacer(Modifier.height(16.dp))
        Surface(
            onClick = actions.onSearch,
            shape = RoundedCornerShape(28.dp),
            color = MaterialTheme.colorScheme.surfaceContainerHigh,
            modifier = Modifier.fillMaxWidth().height(56.dp),
        ) {
            Row(Modifier.padding(horizontal = 20.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Rounded.Search, null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(Modifier.width(12.dp))
                Text("Search notes", style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

@Composable
private fun Avatar(account: String?, onClick: () -> Unit) {
    Surface(onClick = onClick, shape = CircleShape, color = MaterialTheme.colorScheme.primaryContainer, modifier = Modifier.size(44.dp)) {
        Box(contentAlignment = Alignment.Center) {
            Text((account?.firstOrNull() ?: 'A').uppercase(), style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onPrimaryContainer)
        }
    }
}

@Composable
private fun PageCarousel(pages: List<PageEntity>, onOpen: (String) -> Unit, notebooks: List<NotebookEntity>) {
    LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        items(pages, key = { it.id }) { p ->
            val accent = parseHexColor(notebooks.firstOrNull { it.id == p.notebookId }?.color) ?: accentFor(p.sectionId ?: p.notebookId ?: p.id)
            Card(
                onClick = { onOpen(p.id) },
                shape = RoundedCornerShape(22.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow),
                modifier = Modifier.width(220.dp).height(150.dp),
            ) {
                Column(Modifier.padding(16.dp)) {
                    Box(Modifier.size(width = 28.dp, height = 4.dp).clip(RoundedCornerShape(2.dp)).background(accent))
                    Spacer(Modifier.height(12.dp))
                    Text(p.title.ifBlank { "Untitled" }, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    Spacer(Modifier.height(4.dp))
                    Text(p.preview, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                    Text(friendlyDate(p.updatedAt), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.outline)
                }
            }
        }
    }
}

@Composable
private fun ShortcutTile(label: String, count: Int, icon: androidx.compose.ui.graphics.vector.ImageVector, tint: Color, onClick: () -> Unit, modifier: Modifier) {
    Surface(onClick = onClick, shape = RoundedCornerShape(20.dp), color = MaterialTheme.colorScheme.surfaceContainerLow, modifier = modifier) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(36.dp).clip(RoundedCornerShape(12.dp)).background(tint.copy(alpha = 0.16f)), contentAlignment = Alignment.Center) {
                Icon(icon, null, tint = tint, modifier = Modifier.size(20.dp))
            }
            Spacer(Modifier.width(12.dp))
            Column {
                Text(label, style = MaterialTheme.typography.titleSmall)
                Text(if (count == 1) "1 note" else "$count notes", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

@Composable
fun NotebookCard(nb: NotebookEntity, onClick: () -> Unit) {
    val color = parseHexColor(nb.color) ?: accentFor(nb.id)
    Card(
        onClick = onClick,
        shape = RoundedCornerShape(24.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow),
        modifier = Modifier.fillMaxWidth().height(132.dp),
    ) {
        Box(Modifier.fillMaxSize().background(Brush.linearGradient(listOf(color.copy(alpha = 0.22f), color.copy(alpha = 0.04f))))) {
            Column(Modifier.padding(16.dp).fillMaxSize()) {
                Box(Modifier.size(40.dp).clip(RoundedCornerShape(14.dp)).background(color), contentAlignment = Alignment.Center) {
                    Icon(iconFor(nb.icon), null, tint = Color.White, modifier = Modifier.size(22.dp))
                }
                Spacer(Modifier.weight(1f))
                Text(nb.name, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                val meta = listOfNotNull(
                    nb.importantCount.takeIf { it > 0 }?.let { "$it important" },
                    nb.flaggedCount.takeIf { it > 0 }?.let { "$it flagged" },
                    nb.kind?.takeIf { it != "standard" }?.replaceFirstChar { it.uppercase() },
                ).joinToString(" · ")
                if (meta.isNotEmpty()) Text(meta, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
            }
        }
    }
}

