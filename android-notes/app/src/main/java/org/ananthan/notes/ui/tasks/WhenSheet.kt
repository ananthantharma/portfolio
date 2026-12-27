package org.ananthan.notes.ui.tasks

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.temporal.TemporalAdjusters
import kotlinx.serialization.json.add
import org.ananthan.notes.api.PRIORITIES
import org.ananthan.notes.greetings.next
import org.ananthan.notes.tasks.TaskEntity
import org.ananthan.notes.ui.common.Chip
import org.ananthan.notes.ui.common.DayDialog
import org.ananthan.notes.ui.common.LineButton
import org.ananthan.notes.ui.common.MainButton
import org.ananthan.notes.ui.common.Say
import org.ananthan.notes.ui.common.Sheet
import org.ananthan.notes.ui.theme.tones

/** The days most tasks move to, from [today]: tomorrow, the weekend, next week. */
fun quickDays(today: LocalDate): List<Pair<String, LocalDate>> = buildList {
    add("Today" to today)
    add("Tomorrow" to today.plusDays(1))
    val sat = today.with(TemporalAdjusters.next(DayOfWeek.SATURDAY))
    if (today.dayOfWeek < DayOfWeek.FRIDAY) add("Saturday" to sat)
    val mon = today.with(TemporalAdjusters.next(DayOfWeek.MONDAY))
    if (mon != today.plusDays(1)) add("Monday" to mon)
    add("In a week" to today.plusWeeks(1))
}.distinctBy { it.second }

/** Swipe a task to the left (or hold it): when, and how urgent. One tap saves. */
@Composable
fun WhenSheet(task: TaskEntity, onDue: (String?) -> Unit, onPriority: (String) -> Unit, onOpen: () -> Unit, onDone: () -> Unit, onDismiss: () -> Unit) {
    Sheet(onDismiss, task.title) { WhenBody(task, onDue, onPriority, onOpen, onDone) }
}

@Composable
internal fun WhenBody(task: TaskEntity, onDue: (String?) -> Unit, onPriority: (String) -> Unit, onOpen: () -> Unit, onDone: () -> Unit, today: LocalDate = LocalDate.now()) {
    var picking by remember { mutableStateOf(false) }
    Label("When", first = true)
    DayChips(task.dueDay, today, onPick = { picking = true }, onDue = onDue)
    Label("How urgent")
    PriorityPicker(task.priority, onPriority)
    Row(Modifier.fillMaxWidth().padding(top = 20.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        LineButton(onOpen, Modifier.weight(1f)) { Say("Open") }
        MainButton(onDone, Modifier.weight(1f)) { Say(if (task.done) "Not done yet" else "Done", Icons.Rounded.Check) }
    }
    if (picking) DayDialog(task.dueDay, onPick = { picking = false; onDue(it) }, onDismiss = { picking = false })
}

/** Days to tap, then any other day, then none. */
@Composable
internal fun DayChips(day: String?, today: LocalDate, onPick: () -> Unit, onDue: (String?) -> Unit) {
    val quick = remember(today) { quickDays(today) }
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        quick.forEach { (name, d) -> Chip(day == d.toString(), { onDue(if (day == d.toString()) null else d.toString()) }, name) }
        val other = day?.takeIf { d -> quick.none { it.second.toString() == d } }
        Chip(other != null, onPick, other?.let { dueLabel(it, today) } ?: "Pick a day", icon = Icons.Outlined.CalendarMonth)
        if (day != null) Chip(false, { onDue(null) }, "No date", icon = Icons.Outlined.Close)
    }
}

/** None, Low, Medium, High, each with the ring it gives the task. */
@Composable
internal fun PriorityPicker(priority: String, onPriority: (String) -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(Modifier.fillMaxWidth().selectableGroup(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        PRIORITIES.forEach { p ->
            val on = p == priority
            val ink = priorityColor(p)
            Surface(selected = on, onClick = { onPriority(p) }, modifier = Modifier.weight(1f).height(40.dp), shape = RoundedCornerShape(11.dp), color = if (on) c.primaryContainer else c.surface,
                contentColor = if (on) c.onPrimaryContainer else c.onSurface, border = if (on) null else BorderStroke(1.dp, MaterialTheme.tones.edge)) {
                Row(horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
                    if (ink != null) Box(Modifier.padding(end = 6.dp).size(9.dp).clip(CircleShape).background(ink))
                    Text(p, style = MaterialTheme.typography.labelLarge, maxLines = 1)
                }
            }
        }
    }
}

/** The name over a part of a form. */
@Composable
internal fun Label(text: String, first: Boolean = false, end: (@Composable () -> Unit)? = null) {
    Row(Modifier.fillMaxWidth().padding(top = if (first) 0.dp else 18.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(text, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f).semantics { heading() })
        end?.invoke()
    }
}
