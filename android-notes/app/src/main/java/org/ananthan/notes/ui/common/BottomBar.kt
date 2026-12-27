package org.ananthan.notes.ui.common

import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.StickyNote2
import androidx.compose.material.icons.automirrored.rounded.StickyNote2
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Lightbulb
import androidx.compose.material.icons.outlined.PeopleOutline
import androidx.compose.material.icons.outlined.Receipt
import androidx.compose.material.icons.outlined.ShowChart
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Lightbulb
import androidx.compose.material.icons.rounded.People
import androidx.compose.material.icons.rounded.Receipt
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Left to right as on screen: Stocks at the left, Tasks (where the app opens) at the right. */
@Suppress("DEPRECATION") // a chart line reads the same in both directions
enum class Tab(val route: String, val label: String, val icon: ImageVector, val chosen: ImageVector = icon) {
    Stocks("stocks", "Stocks", Icons.Outlined.ShowChart),
    Invoices("invoices", "Invoices", Icons.Outlined.Receipt, Icons.Rounded.Receipt),
    Bookmarks("bookmarks", "Bookmarks", Icons.Outlined.BookmarkBorder, Icons.Rounded.Bookmark),
    Contacts("contacts", "Contacts", Icons.Outlined.PeopleOutline, Icons.Rounded.People),
    Home("home", "Notes", Icons.AutoMirrored.Outlined.StickyNote2, Icons.AutoMirrored.Rounded.StickyNote2),
    Remember("remember", "Remember", Icons.Outlined.Lightbulb, Icons.Rounded.Lightbulb),
    Tasks("tasks", "Tasks", Icons.Outlined.CheckCircle, Icons.Rounded.CheckCircle),
}

/** The slim tab bar (52dp, against Android's usual 80dp). Seven tabs fit a 360dp phone; names shrink a little when they must. */
@Composable
fun BottomBar(current: Tab?, badges: Map<Tab, Int> = emptyMap(), onSelect: (Tab) -> Unit) {
    val c = MaterialTheme.colorScheme
    Surface(color = c.background) {
        Column(Modifier.navigationBarsPadding()) {
            Line()
            BoxWithConstraints {
            // One size for all seven names: as large as you set your text, as long as the longest still fits
            val style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp, lineHeight = 13.sp)
            val measure = rememberTextMeasurer()
            val room = with(LocalDensity.current) { constraints.maxWidth / Tab.entries.size - 3.dp.roundToPx() }
            val longest = remember(measure, style) { Tab.entries.maxOf { measure.measure(it.label, style.copy(fontWeight = FontWeight.SemiBold), softWrap = false).size.width } }
            val names = if (longest <= room) style else style.copy(fontSize = style.fontSize * (room.toFloat() / longest), lineHeight = style.lineHeight * (room.toFloat() / longest))
            Row(Modifier.fillMaxWidth().height(52.dp).selectableGroup()) {
                Tab.entries.forEach { tab ->
                    val selected = tab == current
                    val ink by animateColorAsState(if (selected) c.onPrimaryContainer else c.onSurfaceVariant, label = "tab")
                    val behind by animateColorAsState(if (selected) c.primaryContainer else c.primaryContainer.copy(alpha = 0f), label = "tab-behind")
                    Column(Modifier.weight(1f).fillMaxHeight().selectable(selected, role = Role.Tab) { onSelect(tab) }.padding(top = 5.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        Box(Modifier.size(width = 42.dp, height = 25.dp), contentAlignment = Alignment.Center) {
                            Box(Modifier.matchParentSize().clip(RoundedCornerShape(9.dp)).background(behind))
                            Icon(if (selected) tab.chosen else tab.icon, null, Modifier.size(20.dp), tint = ink)
                            val badge = badges[tab] ?: 0
                            if (badge > 0) Box(Modifier.align(Alignment.TopEnd).clip(RoundedCornerShape(8.dp)).background(c.primary).padding(horizontal = 4.dp), contentAlignment = Alignment.Center) {
                                Text(if (badge > 99) "99+" else "$badge", fontSize = 9.sp, lineHeight = 13.sp, fontWeight = FontWeight.SemiBold, color = c.onPrimary, style = MaterialTheme.typography.labelSmall)
                            }
                        }
                        Text(tab.label, style = names, color = ink, fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium, maxLines = 1, softWrap = false, modifier = Modifier.padding(top = 2.dp))
                    }
                }
            }
            }
        }
    }
}
