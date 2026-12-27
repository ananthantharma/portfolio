package org.ananthan.notes.ui.home

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Cake
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.automirrored.outlined.LibraryBooks
import androidx.compose.material.icons.outlined.PriorityHigh
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.unit.dp
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import org.ananthan.notes.auth.SessionState
import org.ananthan.notes.data.NotebookEntity
import org.ananthan.notes.ui.common.AccountButton
import org.ananthan.notes.ui.common.AddButton
import org.ananthan.notes.ui.common.ButtonShape
import org.ananthan.notes.ui.common.Chip
import org.ananthan.notes.ui.common.ChipLine
import org.ananthan.notes.ui.common.EmptyState
import org.ananthan.notes.ui.common.Frame
import org.ananthan.notes.ui.common.FrameTop
import org.ananthan.notes.ui.common.ListRow
import org.ananthan.notes.ui.common.PageRow
import org.ananthan.notes.ui.common.RowBones
import org.ananthan.notes.ui.common.SectionLabel
import org.ananthan.notes.ui.common.StatusBanners
import org.ananthan.notes.ui.common.Tile
import org.ananthan.notes.ui.common.greeting
import org.ananthan.notes.ui.common.iconFor
import org.ananthan.notes.ui.common.parseHexColor
import org.ananthan.notes.ui.theme.figures
import org.ananthan.notes.ui.theme.tones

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

/** The notes tab: search, shortcuts, what you had open last, and every notebook. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(ui: HomeUi, actions: HomeActions, now: LocalDateTime = remember { LocalDateTime.now() }) {
    val names = remember(ui.notebooks) { ui.notebooks.associate { it.id to it.name } }
    var allRecent by rememberSaveable { mutableStateOf(false) }
    Frame(
        top = {
            FrameTop("Notes", line = AnnotatedString("${greeting(now.hour)} · ${now.format(DateTimeFormatter.ofPattern("EEEE d MMMM"))}")) {
                AccountButton(ui.account, actions.onSettings)
            }
        },
        floating = { AddButton(Icons.Outlined.Edit, "Quick note", actions.onQuickNote) },
    ) { bottom ->
        PullToRefreshBox(isRefreshing = ui.refreshing, onRefresh = actions.onRefresh) {
            LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(top = 12.dp, bottom = bottom + 84.dp)) {
                item(key = "search") { SearchButton("Search all notes", actions.onSearch) }
                item(key = "status") { StatusBanners(ui.session == SessionState.Expired, ui.offline, ui.pending, actions.onSignIn, Modifier.padding(top = 6.dp)) }
                item(key = "chips") {
                    ChipLine(Modifier.padding(top = 10.dp, bottom = 2.dp)) {
                        Chip(false, actions.onStarred, "Starred", icon = Icons.Rounded.Star, count = ui.starred.size.takeIf { it > 0 }, ink = MaterialTheme.tones.star)
                        Chip(false, actions.onFlagged, "Flagged", icon = Icons.Outlined.Flag, count = ui.flagged.size.takeIf { it > 0 }, ink = MaterialTheme.tones.high)
                        Chip(false, actions.onGreetings, "Greetings", icon = Icons.Outlined.Cake)
                    }
                }
                if (ui.recent.isNotEmpty()) {
                    val more = ui.recent.size > RECENT
                    item(key = "recent") { SectionLabel("Recent", action = if (!more) null else if (allRecent) "Show fewer" else "Show all", onAction = { allRecent = !allRecent }) }
                    items(if (allRecent) ui.recent else ui.recent.take(RECENT), key = { "r-${it.id}" }) { p ->
                        PageRow(p, { actions.onOpenPage(p.id) }, Modifier.animateItem(), where = names[p.notebookId])
                    }
                }
                item(key = "notebooks") { SectionLabel("Notebooks", count = ui.notebooks.size.takeIf { it > 0 }) }
                items(ui.notebooks, key = { "n-${it.id}" }) { nb -> NotebookRow(nb) { actions.onOpenNotebook(nb.id) } }
                if (ui.notebooks.isEmpty()) item(key = "none") {
                    if (ui.loaded) EmptyState(Icons.AutoMirrored.Outlined.LibraryBooks, "No notebooks yet", "Notebooks you make on the website show up here.") else RowBones()
                }
            }
        }
    }
}

/** How many recent pages show before you ask for all of them. */
private const val RECENT = 4

/** Looks like a search field, opens the search page. */
@Composable
fun SearchButton(hint: String, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp).height(44.dp).clip(ButtonShape).background(c.surfaceVariant).clickable(role = Role.Button, onClick = onClick).padding(start = 13.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(Icons.Outlined.Search, null, Modifier.size(19.dp), tint = c.outline)
        Text(hint, style = MaterialTheme.typography.bodyLarge, color = c.outline, modifier = Modifier.padding(start = 10.dp))
    }
}

/** What a special notebook holds ("Vendor", "People"), unless its name says so already. */
internal fun kindLabel(nb: NotebookEntity): String? = nb.kind?.takeIf { it != "standard" && !nb.name.contains(it, ignoreCase = true) }?.replaceFirstChar { it.uppercase() }

@Composable
private fun NotebookRow(nb: NotebookEntity, onClick: () -> Unit) {
    ListRow(nb.name, lead = { Tile(nb.name, color = parseHexColor(nb.color), icon = iconFor(nb.icon)) }, onClick = onClick,
        end = {
            kindLabel(nb)?.let { Text(it, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.outline, modifier = Modifier.padding(start = 10.dp)) }
            if (nb.importantCount > 0) Count(Icons.Outlined.PriorityHigh, nb.importantCount, "important", MaterialTheme.tones.medium)
            if (nb.flaggedCount > 0) Count(Icons.Outlined.Flag, nb.flaggedCount, "flagged", MaterialTheme.tones.high)
        })
}

@Composable
private fun Count(icon: ImageVector, n: Int, what: String, ink: Color) {
    Row(Modifier.padding(start = 10.dp).clearAndSetSemantics { contentDescription = "$n $what" }, verticalAlignment = Alignment.CenterVertically) {
        Icon(icon, null, Modifier.size(15.dp), tint = ink)
        Text("$n", style = MaterialTheme.typography.labelMedium.figures, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(start = 2.dp))
    }
}
