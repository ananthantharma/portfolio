package org.ananthan.notes.ui.common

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
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.material.icons.outlined.Lightbulb
import androidx.compose.material.icons.outlined.PermContactCalendar
import androidx.compose.material.icons.outlined.ReceiptLong
import androidx.compose.material.icons.outlined.ShowChart
import androidx.compose.material.icons.outlined.Spa
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Left to right as on screen: Stocks at the left, Tasks (where the app opens) at the right. */
enum class Tab(val route: String, val label: String, val icon: ImageVector) {
    Stocks("stocks", "Stocks", Icons.Outlined.ShowChart),
    Invoices("invoices", "Invoices", Icons.Outlined.ReceiptLong),
    Bookmarks("bookmarks", "Bookmarks", Icons.Outlined.BookmarkBorder),
    Contacts("contacts", "Contacts", Icons.Outlined.PermContactCalendar),
    Home("home", "Notes", Icons.Outlined.Spa),
    Remember("remember", "Remember", Icons.Outlined.Lightbulb),
    Tasks("tasks", "Tasks", Icons.Outlined.TaskAlt),
}

/** Slim white tab bar (56dp, against Android's usual 80dp) with a hairline top; the current tab is terracotta. Seven tabs fit a 360dp phone; labels shrink a little when they must. */
@Composable
fun BottomBar(current: Tab?, badges: Map<Tab, Int> = emptyMap(), onSelect: (Tab) -> Unit) {
    Surface(color = MaterialTheme.colorScheme.surfaceContainerLowest) {
        Column(Modifier.navigationBarsPadding()) {
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
            Row(Modifier.fillMaxWidth().height(56.dp).selectableGroup()) {
                Tab.entries.forEach { tab ->
                    val selected = tab == current
                    val color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline
                    Column(
                        Modifier.weight(1f).fillMaxHeight().selectable(selected, role = Role.Tab) { onSelect(tab) }.padding(top = 8.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        val badge = badges[tab] ?: 0
                        androidx.compose.material3.BadgedBox(badge = {
                            if (badge > 0) androidx.compose.material3.Badge(containerColor = MaterialTheme.colorScheme.primary) {
                                Text(if (badge > 99) "99+" else "$badge")
                            }
                        }) { Icon(tab.icon, null, Modifier.size(22.dp), tint = color) }
                        androidx.compose.foundation.text.BasicText(tab.label.uppercase(),
                            style = MaterialTheme.typography.labelSmall.copy(fontSize = 9.sp, letterSpacing = 0.3.sp, color = color,
                                fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold),
                            maxLines = 1, softWrap = false, modifier = Modifier.padding(top = 3.dp, start = 1.dp, end = 1.dp),
                            autoSize = androidx.compose.foundation.text.TextAutoSize.StepBased(minFontSize = 7.sp, maxFontSize = 9.sp, stepSize = 0.25.sp))
                    }
                }
            }
        }
    }
}
