package org.ananthan.notes.ui.lists

import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Flag
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Star
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import org.ananthan.notes.data.PageEntity
import org.ananthan.notes.ui.common.CollapsingListScreen
import org.ananthan.notes.ui.common.EmptyState
import org.ananthan.notes.ui.common.PageCard

enum class PageList(val route: String, val title: String, val color: Color) {
    Starred("starred", "Starred", Color(0xFFF59E0B)),
    Flagged("flagged", "Flagged", Color(0xFFEF4444)),
    Recent("recent", "Recently opened", Color(0xFF6366F1)),
}

/** Starred / flagged / recent pages (those known to the phone). */
@Composable
fun PageListScreen(list: PageList, pages: List<PageEntity>, onBack: () -> Unit, onRefresh: () -> Unit, refreshing: Boolean, onOpenPage: (String) -> Unit) {
    CollapsingListScreen(list.title, list.color, onBack, refreshing, onRefresh) {
        items(pages, key = { it.id }) { PageCard(it, onClick = { onOpenPage(it.id) }) }
        if (pages.isEmpty()) item {
            when (list) {
                PageList.Starred -> EmptyState(Icons.Rounded.Star, "No starred notes", "Tap the star on a page to keep it here.")
                PageList.Flagged -> EmptyState(Icons.Rounded.Flag, "No flagged notes", "Flag a page to follow up on it later.")
                PageList.Recent -> EmptyState(Icons.Rounded.History, "Nothing opened yet", "Pages you open show up here.")
            }
        }
    }
}
