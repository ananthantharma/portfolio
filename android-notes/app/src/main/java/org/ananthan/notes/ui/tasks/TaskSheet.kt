package org.ananthan.notes.ui.tasks

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.foundation.layout.size
import androidx.compose.material3.IconButton
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.AttachFile
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import org.ananthan.notes.api.DraftTask
import org.ananthan.notes.api.PRIORITIES
import org.ananthan.notes.tasks.TaskEntity
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

/** Fields being edited in [TaskSheet]. */
data class TaskForm(val title: String = "", val notes: String = "", val priority: String = "None", val dueDay: String? = null, val items: List<String> = emptyList(),
    /** Files chosen for a new task (sent once it is saved). */
    val files: List<org.ananthan.notes.ui.files.PickedFile> = emptyList())

/**
 * One sheet for both a new task and an existing one. For an existing task the checklist ticks
 * live, and the other fields are saved when you tap Save.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TaskSheet(
    task: TaskEntity?,
    onDismiss: () -> Unit,
    onSave: (TaskForm) -> Unit,
    onToggleDone: (Boolean) -> Unit = {},
    onToggleItem: (String, Boolean) -> Unit = { _, _ -> },
    onAddItem: (String) -> Unit = {},
    onOpenPage: ((String) -> Unit)? = null,
    linkTitle: String? = null,
    files: List<org.ananthan.notes.ui.files.FileItem> = emptyList(),
    uploads: List<org.ananthan.notes.files.PendingUpload> = emptyList(),
    onAddFiles: ((List<org.ananthan.notes.ui.files.PickedFile>) -> Unit)? = null,
    onRemoveFile: (org.ananthan.notes.ui.files.FileItem) -> Unit = {},
    onCancelUpload: (String) -> Unit = {},
    onRetryUpload: (String) -> Unit = {},
) {
    var form by remember(task?.id) { mutableStateOf(TaskForm(task?.title.orEmpty(), task?.notes.orEmpty(), task?.priority ?: "None", task?.dueDay)) }
    var newItem by rememberSaveable { mutableStateOf("") }
    var picking by remember { mutableStateOf(false) }
    val today = LocalDate.now()

    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = MaterialTheme.colorScheme.background) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 22.dp).imePadding().navigationBarsPadding().padding(bottom = 16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (task != null) TickCircle(task.done, onToggleDone, task.title, size = 26)
                Text(if (task == null) "New task" else if (task.done) "Done" else "Task", style = MaterialTheme.typography.headlineSmall, modifier = Modifier.padding(start = 6.dp))
            }
            Spacer(Modifier.height(12.dp))
            OutlinedTextField(form.title, { form = form.copy(title = it) }, Modifier.fillMaxWidth(), label = { Text("What needs doing?") },
                shape = RoundedCornerShape(14.dp), keyboardOptions = KeyboardOptions(imeAction = ImeAction.Next))

            Label("Due")
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("Today" to today, "Tomorrow" to today.plusDays(1)).forEach { (name, d) ->
                    FilterChip(form.dueDay == d.toString(), { form = form.copy(dueDay = if (form.dueDay == d.toString()) null else d.toString()) }, { Text(name) })
                }
                val other = form.dueDay?.takeIf { it != today.toString() && it != today.plusDays(1).toString() }
                FilterChip(other != null, { picking = true }, { Text(other?.let { dueLabel(it) } ?: "Pick a day") })
                if (form.dueDay != null) TextButton(onClick = { form = form.copy(dueDay = null) }) { Text("Clear") }
            }

            Label("Priority")
            SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                PRIORITIES.forEachIndexed { i, p ->
                    SegmentedButton(form.priority == p, { form = form.copy(priority = p) }, SegmentedButtonDefaults.itemShape(i, PRIORITIES.size)) { Text(p) }
                }
            }

            Label("Checklist")
            task?.subtasks?.forEach { s ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    TickCircle(s.done, { onToggleItem(s.key, it) }, s.title, size = 20)
                    Text(s.title, style = MaterialTheme.typography.bodyLarge, color = if (s.done) MaterialTheme.colorScheme.outline else MaterialTheme.colorScheme.onSurface)
                }
            }
            form.items.forEach { Text("•  $it", style = MaterialTheme.typography.bodyLarge, modifier = Modifier.padding(start = 12.dp, top = 6.dp, bottom = 6.dp)) }
            val addItem = {
                val t = newItem.trim()
                if (t.isNotEmpty()) { if (task != null) onAddItem(t) else form = form.copy(items = form.items + t); newItem = "" }
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                OutlinedTextField(newItem, { newItem = it }, Modifier.weight(1f), placeholder = { Text("Add an item") }, singleLine = true,
                    shape = RoundedCornerShape(14.dp), keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done), keyboardActions = KeyboardActions(onDone = { addItem() }))
                Spacer(Modifier.width(8.dp))
                androidx.compose.material3.FilledTonalIconButton(onClick = addItem) { Icon(Icons.Outlined.Add, "Add item") }
            }

            Label("Notes")
            OutlinedTextField(form.notes, { form = form.copy(notes = it) }, Modifier.fillMaxWidth().height(110.dp), shape = RoundedCornerShape(14.dp))

            if (onAddFiles != null) {
                val pick = org.ananthan.notes.ui.files.rememberFilePicker { picked ->
                    if (task == null) form = form.copy(files = form.files + picked) else onAddFiles(picked)
                }
                Label("Files")
                if (task == null) {
                    form.files.forEachIndexed { i, f ->
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(org.ananthan.notes.ui.files.fileIcon(f.mime, f.name), null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.primary)
                            Text(f.name, Modifier.weight(1f).padding(start = 10.dp), style = MaterialTheme.typography.bodyMedium, maxLines = 1)
                            IconButton(onClick = { form = form.copy(files = form.files.filterIndexed { j, _ -> j != i }) }) { Icon(Icons.Outlined.Close, "Remove ${f.name}") }
                        }
                    }
                } else {
                    org.ananthan.notes.ui.files.FilesList(files, uploads, onRemoveFile, onCancelUpload, onRetryUpload)
                }
                TextButton(onClick = pick) {
                    Icon(Icons.Outlined.AttachFile, null, Modifier.size(18.dp)); Spacer(Modifier.width(6.dp)); Text("Add file")
                }
            }

            val page = task?.sourcePageId
            if (page != null && onOpenPage != null) {
                Spacer(Modifier.height(12.dp))
                AssistChip(onClick = { onOpenPage(page) }, label = { Text("From ${task.sourcePageTitle ?: "a note"}${task.tabName?.let { " · $it" } ?: ""}") },
                    leadingIcon = { Icon(Icons.AutoMirrored.Outlined.OpenInNew, null) })
            } else if (task == null && linkTitle != null) {
                Spacer(Modifier.height(10.dp))
                Text("LINKED TO ${linkTitle.uppercase()}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
            }
            Spacer(Modifier.height(18.dp))
            Button(onClick = { onSave(form) }, enabled = form.title.isNotBlank(), shape = RoundedCornerShape(50), modifier = Modifier.fillMaxWidth().height(50.dp)) {
                Text(if (task == null) "Add task" else "Save")
            }
        }
    }

    if (picking) {
        val state = rememberDatePickerState(initialSelectedDateMillis = form.dueDay?.let { LocalDate.parse(it).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli() })
        DatePickerDialog(
            onDismissRequest = { picking = false },
            confirmButton = { TextButton(onClick = {
                state.selectedDateMillis?.let { form = form.copy(dueDay = Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate().toString()) }
                picking = false
            }) { Text("OK") } },
            dismissButton = { TextButton(onClick = { picking = false }) { Text("Cancel") } },
        ) { DatePicker(state) }
    }
}

fun TaskForm.toDraft() = DraftTask(title.trim(), notes.trim(), priority, dueDay, items)

@Composable
private fun Label(text: String) =
    Text(text.uppercase(), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 18.dp, bottom = 8.dp))
