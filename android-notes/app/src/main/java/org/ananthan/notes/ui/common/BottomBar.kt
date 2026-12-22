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
import androidx.compose.material.icons.outlined.Eco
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

enum class Tab(val route: String, val label: String, val icon: ImageVector) {
    Tasks("tasks", "Tasks", Icons.Outlined.TaskAlt),
    Home("home", "Notes", Icons.Outlined.Spa),
    Stocks("stocks", "Stocks", Icons.Outlined.ShowChart),
    Activity("activity", "Activity", Icons.Outlined.Eco),
}

/** Slim white tab bar (56dp, against Android's usual 80dp) with a hairline top; the current tab is terracotta. */
@Composable
fun BottomBar(current: Tab?, onSelect: (Tab) -> Unit) {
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
                        Icon(tab.icon, null, Modifier.size(22.dp), tint = color)
                        Text(tab.label.uppercase(), color = color, style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp, letterSpacing = 0.8.sp),
                            fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold, modifier = Modifier.padding(top = 3.dp))
                    }
                }
            }
        }
    }
}
