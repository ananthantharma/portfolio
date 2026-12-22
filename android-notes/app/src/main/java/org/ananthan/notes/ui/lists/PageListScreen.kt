package org.ananthan.notes.ui.lists

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import org.ananthan.notes.data.PageEntity
import org.ananthan.notes.ui.common.EmptyState
import org.ananthan.notes.ui.common.PageCard
import org.ananthan.notes.ui.common.PaintedHeaderScreen
import org.ananthan.notes.ui.common.RowPad
import org.ananthan.notes.ui.common.full
import org.ananthan.notes.ui.common.wash
import org.ananthan.notes.ui.theme.Paper

enum class PageList(val route: String, val title: String, val color: Color, val line: String) {
    Starred("starred", "Starred", Paper.Sand, "Notes you keep close"),
    Flagged("flagged", "Flagged", Paper.Coral, "To follow up on"),
    Recent("recent", "Recently opened", Paper.Mist, "Where you left off"),
}

/** Starred / flagged / recent pages. */
@Composable
fun PageListScreen(list: PageList, pages: List<PageEntity>, onBack: () -> Unit, onRefresh: () -> Unit, refreshing: Boolean, onOpenPage: (String) -> Unit) {
    PaintedHeaderScreen(list.title, "list-${list.route}", wash(list.color, list.route), onBack, refreshing, onRefresh, subtitle = list.line) {
        full { androidx.compose.foundation.layout.Spacer(androidx.compose.ui.Modifier.padding(top = 6.dp)) }
        pages.forEach { p -> full(key = p.id) { Box(RowPad) { PageCard(p, onClick = { onOpenPage(p.id) }) } } }
        if (pages.isEmpty()) full {
            when (list) {
                PageList.Starred -> EmptyState(Icons.Outlined.StarOutline, "No starred notes", "Tap the star on a page to keep it here.")
                PageList.Flagged -> EmptyState(Icons.Outlined.Flag, "No flagged notes", "Flag a page to follow up on it later.")
                PageList.Recent -> EmptyState(Icons.Outlined.History, "Nothing opened yet", "Pages you open show up here.")
            }
        }
    }
}
