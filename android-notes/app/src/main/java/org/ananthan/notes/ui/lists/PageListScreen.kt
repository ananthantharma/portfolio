package org.ananthan.notes.ui.lists

import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import org.ananthan.notes.data.PageEntity
import org.ananthan.notes.ui.common.EmptyState
import org.ananthan.notes.ui.common.PageRow
import org.ananthan.notes.ui.notebook.NotesList

enum class PageList(val route: String, val title: String, val line: String) {
    Starred("starred", "Starred", "Notes you keep close"),
    Flagged("flagged", "Flagged", "To follow up on"),
    Recent("recent", "Recently opened", "Where you left off"),
}

/** Starred / flagged / recent pages. */
@Composable
fun PageListScreen(list: PageList, pages: List<PageEntity>, onBack: () -> Unit, onRefresh: () -> Unit, refreshing: Boolean, onOpenPage: (String) -> Unit) {
    NotesList(list.title, if (pages.isEmpty()) list.line else if (pages.size == 1) "1 page" else "${pages.size} pages", null, onBack, refreshing, onRefresh, offline = false, onNewPage = null) {
        items(pages, key = { it.id }) { p -> PageRow(p, { onOpenPage(p.id) }, Modifier.animateItem()) }
        if (pages.isEmpty()) item(key = "empty") {
            when (list) {
                PageList.Starred -> EmptyState(Icons.Outlined.StarOutline, "No starred notes", "Tap the star on a page to keep it here.")
                PageList.Flagged -> EmptyState(Icons.Outlined.Flag, "No flagged notes", "Flag a page to follow up on it later.")
                PageList.Recent -> EmptyState(Icons.Outlined.History, "Nothing opened yet", "Pages you open show up here.")
            }
        }
    }
}
