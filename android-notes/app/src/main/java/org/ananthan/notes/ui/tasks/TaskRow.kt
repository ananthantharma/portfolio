package org.ananthan.notes.ui.tasks

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AttachFile
import androidx.compose.material.icons.outlined.Checklist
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import org.ananthan.notes.tasks.TaskEntity
import org.ananthan.notes.ui.theme.figures
import org.ananthan.notes.ui.theme.tones

/** The colour that says how urgent it is, the same as on the website; null when it isn't set. */
@Composable
fun priorityColor(p: String): Color? = when (p) { "High" -> MaterialTheme.tones.high; "Medium" -> MaterialTheme.tones.medium; "Low" -> MaterialTheme.tones.low; else -> null }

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

/** Round tick: a ring in the priority's colour, filled green with a check once done. */
@Composable
fun TickCircle(done: Boolean, onToggle: (Boolean) -> Unit, label: String, size: Int = 24, height: Dp = 44.dp, priority: String = "None") {
    val haptics = LocalHapticFeedback.current
    val c = MaterialTheme.colorScheme
    val mark = priorityColor(priority)
    val fill by animateColorAsState(if (done) c.primary else mark?.copy(alpha = 0.12f) ?: c.primary.copy(alpha = 0f), label = "tick")
    val ring by animateColorAsState(if (done) c.primary else mark ?: c.outline.copy(alpha = 0.8f), label = "ring")
    Box(
        Modifier.size(width = 44.dp, height = height).clip(CircleShape).clickable(role = Role.Checkbox) {
            haptics.performHapticFeedback(if (done) HapticFeedbackType.ToggleOff else HapticFeedbackType.ToggleOn); onToggle(!done)
        }.semantics { contentDescription = if (done) "Mark $label not done" else "Mark $label done" },
        contentAlignment = Alignment.Center,
    ) {
        Box(Modifier.size(size.dp).clip(CircleShape).background(fill).border(1.75.dp, ring, CircleShape), contentAlignment = Alignment.Center) {
            AnimatedVisibility(done, enter = scaleIn(initialScale = 0.4f) + fadeIn(), exit = fadeOut()) {
                Icon(Icons.Rounded.Check, null, tint = c.onPrimary, modifier = Modifier.size((size - 6).dp))
            }
        }
    }
}

/** One line per task: tick (its colour is the priority), title, checklist progress, files, due day. */
@Composable
fun TaskRow(task: TaskEntity, onToggle: (Boolean) -> Unit, onOpen: () -> Unit, modifier: Modifier = Modifier, onHold: (() -> Unit)? = null, today: LocalDate = LocalDate.now()) {
    val haptics = LocalHapticFeedback.current
    val c = MaterialTheme.colorScheme
    Row(
        modifier.fillMaxWidth().combinedClickable(onLongClick = onHold?.let { h -> { haptics.performHapticFeedback(HapticFeedbackType.LongPress); h() } }, onLongClickLabel = "When and how urgent", onClick = onOpen)
            .heightIn(min = 40.dp).padding(start = 4.dp, end = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        TickCircle(task.done, onToggle, task.title, size = 19, height = 40.dp, priority = task.priority)
        Text(task.title, style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis,
            color = if (task.done) c.outline else c.onSurface, textDecoration = if (task.done) TextDecoration.LineThrough else null,
            modifier = Modifier.weight(1f).padding(start = 1.dp).then(if (task.priority == "None" || task.done) Modifier else Modifier.semantics { stateDescription = "${task.priority} priority" }))
        if (task.subtasks.isNotEmpty()) Meta(Icons.Outlined.Checklist, "${task.subtasks.count { it.done }}/${task.subtasks.size}")
        if (task.files.isNotEmpty()) Meta(Icons.Outlined.AttachFile, "${task.files.size}")
        val due = if (task.done) null else dueLabel(task.dueDay, today)?.removePrefix("Overdue · ")
        if (due != null) {
            val late = task.dueDay!! < today.toString()
            Text(due, style = MaterialTheme.typography.labelMedium, maxLines = 1, color = if (late) c.error else if (due == "Today") MaterialTheme.tones.due else c.onSurfaceVariant,
                modifier = Modifier.padding(start = 10.dp).then(if (late) Modifier.semantics { contentDescription = "Overdue, $due" } else Modifier))
        }
    }
}

@Composable
private fun Meta(icon: ImageVector, text: String) {
    Row(Modifier.padding(start = 9.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(icon, null, Modifier.size(14.dp), tint = MaterialTheme.colorScheme.outline)
        Text(text, style = MaterialTheme.typography.labelMedium.figures, color = MaterialTheme.colorScheme.outline, maxLines = 1, modifier = Modifier.padding(start = 3.dp))
    }
}
