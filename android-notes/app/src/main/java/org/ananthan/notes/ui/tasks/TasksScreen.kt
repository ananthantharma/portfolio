package org.ananthan.notes.ui.tasks

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Mic
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.material3.VerticalDivider
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import org.ananthan.notes.api.DraftTask
import org.ananthan.notes.auth.SessionState
import org.ananthan.notes.tasks.TaskEntity
import org.ananthan.notes.ui.common.EmptyState
import org.ananthan.notes.ui.common.RowGroup
import org.ananthan.notes.ui.common.StatusBanners
import org.ananthan.notes.ui.common.greeting
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter

/** Everything the Tasks screen can ask for. */
data class TasksActions(
    val onRefresh: () -> Unit = {},
    val onToggle: (String, Boolean) -> Unit = { _, _ -> },
    val onToggleItem: (String, String, Boolean) -> Unit = { _, _, _ -> },
    val onAddItem: (String, String) -> Unit = { _, _ -> },
    val onEdit: (String, TaskForm) -> Unit = { _, _ -> },
    val onAdd: (DraftTask) -> Unit = {},
    val onHeard: (String) -> Unit = {},
    val onEditDraft: (Int, DraftTask) -> Unit = { _, _ -> },
    val onRemoveDraft: (Int) -> Unit = {},
    val onSaveDrafts: () -> Unit = {},
    val onDismissReview: () -> Unit = {},
    val onOpenPage: (String) -> Unit = {},
    val onSignIn: () -> Unit = {},
    val onSettings: () -> Unit = {},
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TasksScreen(ui: TasksUi, actions: TasksActions, account: String? = null) {
    var openId by rememberSaveable { mutableStateOf<String?>(null) }
    var adding by rememberSaveable { mutableStateOf(false) }
    var voice by rememberSaveable { mutableStateOf(false) }
    val speech = rememberSpeech { actions.onHeard(it) }
    val all = remember(ui.groups) { ui.groups.flatMap { it.second } }

    Scaffold(
        floatingActionButton = {
            ExtendedFloatingActionButton(
                onClick = { voice = true; speech.start() },
                containerColor = MaterialTheme.colorScheme.primary, contentColor = MaterialTheme.colorScheme.onPrimary,
                shape = RoundedCornerShape(50), icon = { Icon(Icons.Outlined.Mic, null) }, text = { Text("Speak") },
            )
        },
    ) { padding ->
        PullToRefreshBox(isRefreshing = ui.refreshing, onRefresh = actions.onRefresh, modifier = Modifier.padding(padding)) {
            LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(start = 22.dp, end = 22.dp, bottom = 110.dp)) {
                item { Header(ui, account, actions.onSettings) }
                item { StatusBanners(ui.session == SessionState.Expired, ui.offline, ui.pending, actions.onSignIn, Modifier.padding(top = 12.dp)) }
                item { QuickAdd(onAdd = { actions.onAdd(DraftTask(it)) }, onDetails = { adding = true }, onMic = { voice = true; speech.start() }) }
                ui.groups.forEach { (group, tasks) ->
                    item(key = "h-${group.name}") { CompactHeader(group.title, tasks.size) }
                    item(key = "g-${group.name}") {
                        RowGroup(tasks) { t -> TaskRow(t, onToggle = { actions.onToggle(t.id, it) }, onOpen = { openId = t.id }) }
                    }
                }
                if (ui.loaded && ui.groups.isEmpty()) item {
                    EmptyState(Icons.Outlined.TaskAlt, "Nothing on your plate", "Add a task above, or tap Speak and say what you need to do.")
                }
            }
        }
    }

    val open = all.firstOrNull { it.id == openId }
    if (open != null) TaskSheet(
        task = open,
        onDismiss = { openId = null },
        onSave = { actions.onEdit(open.id, it); openId = null },
        onToggleDone = { actions.onToggle(open.id, it) },
        onToggleItem = { key, done -> actions.onToggleItem(open.id, key, done) },
        onAddItem = { actions.onAddItem(open.id, it) },
        onOpenPage = { openId = null; actions.onOpenPage(it) },
    )
    if (adding) TaskSheet(task = null, onDismiss = { adding = false }, onSave = { actions.onAdd(it.toDraft()); adding = false })
    if (voice) VoiceSheet(speech, ui.thinking, ui.review,
        onDismiss = { voice = false; speech.cancel(); actions.onDismissReview() },
        onEditDraft = actions.onEditDraft, onRemoveDraft = actions.onRemoveDraft,
        onSave = { actions.onSaveDrafts(); voice = false })
}

@Composable
private fun Header(ui: TasksUi, account: String?, onSettings: () -> Unit) {
    val now = remember { LocalDateTime.now() }
    Column(Modifier.statusBarsPadding().padding(top = 20.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(now.format(DateTimeFormatter.ofPattern("EEEE, d MMMM")).uppercase(), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
                Text(greeting(now.hour), style = MaterialTheme.typography.headlineLarge)
            }
            Surface(onClick = onSettings, shape = CircleShape, color = MaterialTheme.colorScheme.surfaceContainerLowest,
                border = BorderStroke(1.5.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.6f)), modifier = Modifier.size(44.dp)) {
                Box(contentAlignment = Alignment.Center) {
                    Text((account?.firstOrNull() ?: 'A').uppercase(), style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary)
                }
            }
        }
        Spacer(Modifier.height(16.dp))
        val open = ui.groups.filter { it.first != org.ananthan.notes.tasks.TaskGroup.Done }.sumOf { it.second.size }
        Surface(shape = RoundedCornerShape(18.dp), color = MaterialTheme.colorScheme.surfaceContainerLowest,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)), modifier = Modifier.fillMaxWidth()) {
            Row(Modifier.height(IntrinsicSize.Min).padding(vertical = 12.dp)) {
                Stat("Due today", ui.openToday, Modifier.weight(1f))
                VerticalDivider(Modifier.fillMaxHeight(), color = MaterialTheme.colorScheme.outlineVariant)
                Stat("Overdue", ui.overdue, Modifier.weight(1f), if (ui.overdue > 0) MaterialTheme.colorScheme.error else null)
                VerticalDivider(Modifier.fillMaxHeight(), color = MaterialTheme.colorScheme.outlineVariant)
                Stat("Open", open, Modifier.weight(1f))
            }
        }
    }
}


@Composable
private fun CompactHeader(title: String, count: Int) {
    Row(Modifier.fillMaxWidth().padding(top = 18.dp, bottom = 8.dp), verticalAlignment = Alignment.Bottom) {
        Text(title, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Light, modifier = Modifier.weight(1f))
        Text("$count", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.outline)
    }
}

@Composable
private fun Stat(label: String, value: Int, modifier: Modifier, color: Color? = null) {
    Column(modifier.padding(horizontal = 16.dp)) {
        Text(label.uppercase(), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text("$value", style = MaterialTheme.typography.displaySmall, fontWeight = FontWeight.ExtraLight, color = color ?: MaterialTheme.colorScheme.onSurface)
    }
}

@Composable
private fun QuickAdd(onAdd: (String) -> Unit, onDetails: () -> Unit, onMic: () -> Unit) {
    var text by rememberSaveable { mutableStateOf("") }
    val submit = { if (text.isNotBlank()) { onAdd(text.trim()); text = "" } }
    TextField(
        value = text, onValueChange = { text = it },
        placeholder = { Text("Add a task…") },
        singleLine = true,
        leadingIcon = { IconButton(onClick = { if (text.isBlank()) onDetails() else submit() }) { Icon(if (text.isBlank()) Icons.Outlined.Tune else Icons.Outlined.Add, if (text.isBlank()) "Add with details" else "Add") } },
        trailingIcon = { IconButton(onClick = onMic) { Icon(Icons.Outlined.Mic, "Speak tasks", tint = MaterialTheme.colorScheme.primary) } },
        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
        keyboardActions = KeyboardActions(onDone = { submit() }),
        shape = RoundedCornerShape(50),
        colors = TextFieldDefaults.colors(
            focusedIndicatorColor = Color.Transparent, unfocusedIndicatorColor = Color.Transparent,
            focusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLowest, unfocusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLowest,
        ),
        modifier = Modifier.fillMaxWidth().padding(top = 16.dp),
    )
}

