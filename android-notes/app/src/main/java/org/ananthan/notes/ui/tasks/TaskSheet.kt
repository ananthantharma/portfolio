package org.ananthan.notes.ui.tasks

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.ArrowUpward
import androidx.compose.material.icons.outlined.AttachFile
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import org.ananthan.notes.api.DraftTask
import org.ananthan.notes.files.PendingUpload
import org.ananthan.notes.tasks.TaskEntity
import org.ananthan.notes.ui.common.Chip
import org.ananthan.notes.ui.common.DayDialog
import org.ananthan.notes.ui.common.Field
import org.ananthan.notes.ui.common.LineButton
import org.ananthan.notes.ui.common.MainButton
import org.ananthan.notes.ui.common.Say
import org.ananthan.notes.ui.common.Sheet
import org.ananthan.notes.ui.files.FileItem
import org.ananthan.notes.ui.files.FilesList
import org.ananthan.notes.ui.files.PickedFile
import org.ananthan.notes.ui.files.fileIcon
import org.ananthan.notes.ui.files.rememberFilePicker
import org.ananthan.notes.ui.theme.figures

/** Fields being edited in [TaskSheet]. */
data class TaskForm(val title: String = "", val notes: String = "", val priority: String = "None", val dueDay: String? = null, val items: List<String> = emptyList(),
    /** Files chosen for a new task (sent once it is saved). */
    val files: List<PickedFile> = emptyList()) {
    /** Nothing in it that would be missed. */
    val isEmpty get() = title.isBlank() && notes.isBlank() && items.isEmpty() && files.isEmpty()
}

fun TaskEntity.toForm() = TaskForm(title, notes, priority, dueDay)

/**
 * One sheet for both a new task and an existing one. An existing task is saved when the sheet
 * closes, however it closes; a new one is added with the button, and what you typed waits in
 * [draft] when the sheet is swiped away.
 */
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
    files: List<FileItem> = emptyList(),
    uploads: List<PendingUpload> = emptyList(),
    onAddFiles: ((List<PickedFile>) -> Unit)? = null,
    onRemoveFile: (FileItem) -> Unit = {},
    onCancelUpload: (String) -> Unit = {},
    onRetryUpload: (String) -> Unit = {},
    draft: TaskForm = TaskForm(),
    onDraft: (TaskForm) -> Unit = {},
) {
    var form by remember(task?.id) { mutableStateOf(task?.toForm() ?: draft) }
    val change = { f: TaskForm -> form = f; if (task == null) onDraft(f) }
    // The checklist step you are typing. It counts when the sheet closes, also when you didn't press the arrow behind it
    var step by rememberSaveable(task?.id) { mutableStateOf("") }
    val addStep = {
        val t = step.trim()
        if (t.isNotEmpty()) { if (task != null) onAddItem(t) else change(form.copy(items = form.items + t)); step = "" }
    }
    val close = {
        addStep()
        val changed = task != null && form.title.isNotBlank() && form != task.toForm()
        if (changed) onSave(form) else onDismiss()
    }
    Sheet(close) {
        TaskBody(task, form, change, step, { step = it }, addStep, onSave = { if (task == null) { addStep(); onSave(form) } else close() }, onToggleDone, onToggleItem,
            onOpenPage?.let { open -> { id -> addStep(); if (task != null && form.title.isNotBlank() && form != task.toForm()) onSave(form); open(id) } },
            linkTitle, files, uploads, onAddFiles, onRemoveFile, onCancelUpload, onRetryUpload)
    }
}

@Composable
internal fun ColumnScope.TaskBody(
    task: TaskEntity?,
    form: TaskForm,
    change: (TaskForm) -> Unit,
    step: String,
    onStep: (String) -> Unit,
    onAddStep: () -> Unit,
    onSave: () -> Unit,
    onToggleDone: (Boolean) -> Unit = {},
    onToggleItem: (String, Boolean) -> Unit = { _, _ -> },
    onOpenPage: ((String) -> Unit)? = null,
    linkTitle: String? = null,
    files: List<FileItem> = emptyList(),
    uploads: List<PendingUpload> = emptyList(),
    onAddFiles: ((List<PickedFile>) -> Unit)? = null,
    onRemoveFile: (FileItem) -> Unit = {},
    onCancelUpload: (String) -> Unit = {},
    onRetryUpload: (String) -> Unit = {},
    today: LocalDate = LocalDate.now(),
) {
    val c = MaterialTheme.colorScheme
    var picking by remember { mutableStateOf(false) }
    val first = remember { FocusRequester() }
    if (task == null) LaunchedEffect(Unit) { runCatching { first.requestFocus() } }

    Row(verticalAlignment = Alignment.Top) {
        if (task != null) Box(Modifier.offset(x = (-10).dp, y = (-3).dp)) { TickCircle(task.done, onToggleDone, task.title, size = 24, priority = form.priority) }
        PlainField(form.title, { change(form.copy(title = it.replace("\n", " "))) }, "What needs doing?", MaterialTheme.typography.headlineSmall,
            Modifier.weight(1f).padding(top = 7.dp, bottom = 6.dp).focusRequester(first), done = task?.done == true)
    }
    val page = task?.sourcePageId
    if (page != null && onOpenPage != null) Chip(false, { onOpenPage(page) }, "From ${task.sourcePageTitle ?: "a note"}${task.tabName?.let { " · $it" } ?: ""}", Modifier.padding(top = 4.dp), icon = Icons.Outlined.Description)
    else if (task == null && linkTitle != null) Text("Goes with “$linkTitle”", style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant)
    if (task?.vendorName != null) Text(task.vendorName, style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant, modifier = Modifier.padding(top = 4.dp))

    Label("When")
    DayChips(form.dueDay, today, onPick = { picking = true }, onDue = { change(form.copy(dueDay = it)) })
    Label("How urgent")
    PriorityPicker(form.priority) { change(form.copy(priority = it)) }

    val items = task?.subtasks.orEmpty()
    Label("Checklist") { if (items.isNotEmpty()) Text("${items.count { it.done }} of ${items.size}", style = MaterialTheme.typography.labelMedium.figures, color = c.outline) }
    items.forEach { s ->
        Row(Modifier.offset(x = (-13).dp).fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            TickCircle(s.done, { onToggleItem(s.key, it) }, s.title, size = 19)
            Text(s.title, style = MaterialTheme.typography.bodyLarge, color = if (s.done) c.outline else c.onSurface, textDecoration = if (s.done) TextDecoration.LineThrough else null)
        }
    }
    form.items.forEachIndexed { i, s ->
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(17.dp).border(1.5.dp, c.outline, CircleShape))
            Text(s, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f).padding(start = 12.dp))
            IconButton({ change(form.copy(items = form.items.filterIndexed { j, _ -> j != i })) }, Modifier.size(44.dp)) { Icon(Icons.Outlined.Close, "Remove $s", Modifier.size(18.dp), tint = c.onSurfaceVariant) }
        }
    }
    Field(step, onStep, Modifier.fillMaxWidth(), placeholder = { Text("Add an item") }, singleLine = true,
        leadingIcon = { Icon(Icons.Outlined.Add, null, Modifier.size(20.dp), tint = c.onSurfaceVariant) },
        trailingIcon = if (step.isBlank()) null else ({ IconButton(onAddStep) { Icon(Icons.Outlined.ArrowUpward, "Add item", tint = c.primary) } }),
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Done), keyboardActions = KeyboardActions(onDone = { onAddStep() }))

    Label("Notes")
    Field(form.notes, { change(form.copy(notes = it)) }, Modifier.fillMaxWidth(), placeholder = { Text("Anything worth keeping with it") }, minLines = 3,
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))

    if (onAddFiles != null) {
        val pick = rememberFilePicker { picked -> if (task == null) change(form.copy(files = form.files + picked)) else onAddFiles(picked) }
        Label("Files")
        if (task == null) form.files.forEachIndexed { i, f ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(fileIcon(f.mime, f.name), null, Modifier.size(20.dp), tint = c.primary)
                Text(f.name, Modifier.weight(1f).padding(start = 10.dp), style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.MiddleEllipsis)
                IconButton({ change(form.copy(files = form.files.filterIndexed { j, _ -> j != i })) }, Modifier.size(44.dp)) { Icon(Icons.Outlined.Close, "Remove ${f.name}", Modifier.size(18.dp), tint = c.onSurfaceVariant) }
            }
        } else FilesList(files, uploads, onRemoveFile, onCancelUpload, onRetryUpload)
        LineButton(pick, Modifier.padding(top = if (files.isEmpty() && uploads.isEmpty() && form.files.isEmpty()) 0.dp else 8.dp)) { Say("Add a file", Icons.Outlined.AttachFile) }
    }

    MainButton(onSave, Modifier.fillMaxWidth().padding(top = 22.dp), enabled = form.title.isNotBlank()) { Say(if (task == null) "Add task" else "Save") }
    if (picking) DayDialog(form.dueDay, onPick = { picking = false; change(form.copy(dueDay = it)) }, onDismiss = { picking = false })
}

/** Text you can type into where it stands, without a box around it. */
@Composable
fun PlainField(value: String, onValueChange: (String) -> Unit, hint: String, style: TextStyle, modifier: Modifier = Modifier, done: Boolean = false, options: KeyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences)) {
    val c = MaterialTheme.colorScheme
    BasicTextField(value, onValueChange, modifier.semantics { contentDescription = hint }, textStyle = style.copy(color = if (done) c.outline else c.onSurface, textDecoration = if (done) TextDecoration.LineThrough else null),
        cursorBrush = SolidColor(c.primary), keyboardOptions = options, decorationBox = { inner ->
            Box { if (value.isEmpty()) Text(hint, style = style, color = c.outline.copy(alpha = 0.85f)); inner() }
        })
}

fun TaskForm.toDraft() = DraftTask(title.trim(), notes.trim(), priority, dueDay, items)
