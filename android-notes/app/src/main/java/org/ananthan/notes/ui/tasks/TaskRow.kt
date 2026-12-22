package org.ananthan.notes.ui.tasks

import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Checklist
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import org.ananthan.notes.tasks.TaskEntity
import org.ananthan.notes.ui.theme.Paper
import java.time.LocalDate
import java.time.format.DateTimeFormatter

fun priorityColor(p: String): Color? = when (p) { "High" -> Paper.Coral; "Medium" -> Paper.Sand; "Low" -> Paper.Sage; else -> null }

/** "Today", "Tomorrow", "Overdue · 20 Dec", "Fri 26 Dec". */
fun dueLabel(day: String?, today: LocalDate = LocalDate.now()): String? {
    val d = runCatching { LocalDate.parse(day) }.getOrNull() ?: return null
    return when {
        d == today -> "Today"
        d == today.plusDays(1) -> "Tomorrow"
        d.isBefore(today) -> "Overdue · " + d.format(DateTimeFormatter.ofPattern(if (d.year == today.year) "d MMM" else "d MMM yyyy"))
        d.isBefore(today.plusDays(7)) -> d.format(DateTimeFormatter.ofPattern("EEEE"))
        else -> d.format(DateTimeFormatter.ofPattern(if (d.year == today.year) "EEE d MMM" else "d MMM yyyy"))
    }
}

/** Round tick: empty ring, or filled terracotta with a check. */
@Composable
fun TickCircle(done: Boolean, onToggle: (Boolean) -> Unit, label: String, size: Int = 24) {
    val haptics = LocalHapticFeedback.current
    val fill by animateColorAsState(if (done) MaterialTheme.colorScheme.primary else Color.Transparent, label = "tick")
    Box(
        Modifier.size(40.dp).clip(CircleShape).clickable(role = Role.Checkbox) {
            haptics.performHapticFeedback(HapticFeedbackType.LongPress); onToggle(!done)
        }.semantics { contentDescription = if (done) "Mark $label not done" else "Mark $label done" },
        contentAlignment = Alignment.Center,
    ) {
        Box(Modifier.size(size.dp).clip(CircleShape).background(fill)
            .border(1.5.dp, if (done) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline, CircleShape),
            contentAlignment = Alignment.Center) {
            if (done) Icon(Icons.Rounded.Check, null, tint = MaterialTheme.colorScheme.onPrimary, modifier = Modifier.size((size - 8).dp))
        }
    }
}

@Composable
fun TaskRow(task: TaskEntity, onToggle: (Boolean) -> Unit, onOpen: () -> Unit, today: LocalDate = LocalDate.now()) {
    Row(Modifier.fillMaxWidth().clickable(onClick = onOpen).padding(start = 6.dp, end = 14.dp, top = 6.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        TickCircle(task.done, onToggle, task.title)
        Spacer(Modifier.width(6.dp))
        Column(Modifier.weight(1f).padding(vertical = 4.dp)) {
            Text(task.title, style = MaterialTheme.typography.bodyLarge, maxLines = 2, overflow = TextOverflow.Ellipsis,
                color = if (task.done) MaterialTheme.colorScheme.outline else MaterialTheme.colorScheme.onSurface,
                textDecoration = if (task.done) TextDecoration.LineThrough else null)
            val due = if (task.done) null else dueLabel(task.dueDay, today)
            val checklist = task.subtasks.takeIf { it.isNotEmpty() }?.let { "${it.count { s -> s.done }}/${it.size}" }
            if (due != null || checklist != null || task.sourcePageTitle != null) {
                Row(Modifier.padding(top = 2.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                    if (due != null) Text(due.uppercase(), style = MaterialTheme.typography.labelSmall,
                        color = if (due.startsWith("Overdue")) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary)
                    if (checklist != null) Meta(Icons.Outlined.Checklist, checklist)
                    task.sourcePageTitle?.let { Meta(Icons.Outlined.Description, it, Modifier.weight(1f, fill = false)) }
                }
            }
        }
        priorityColor(task.priority)?.let { c ->
            if (!task.done) Box(Modifier.padding(start = 8.dp).size(8.dp).clip(CircleShape).background(c).semantics { contentDescription = "${task.priority} priority" })
        }
    }
}

@Composable
private fun Meta(icon: androidx.compose.ui.graphics.vector.ImageVector, text: String, modifier: Modifier = Modifier) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        Icon(icon, null, Modifier.size(13.dp), tint = MaterialTheme.colorScheme.outline)
        Spacer(Modifier.width(3.dp))
        Text(text, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.outline, maxLines = 1, overflow = TextOverflow.Ellipsis,
            fontWeight = FontWeight.Normal)
    }
}

