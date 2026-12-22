package org.ananthan.notes.ui.tasks

import androidx.compose.foundation.BorderStroke
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.clickable
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.material.icons.outlined.ArrowDropDown
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.FilterList
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.outlined.Link
import androidx.compose.material.icons.outlined.Sell
import androidx.compose.material.icons.outlined.UnfoldLess
import androidx.compose.material.icons.outlined.UnfoldMore
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.TextButton
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import org.ananthan.notes.tasks.Lane
import org.ananthan.notes.tasks.LaneOption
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
import androidx.compose.material.icons.outlined.AutoAwesome
import org.ananthan.notes.ui.files.toItem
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
    val onToggleLane: (String) -> Unit = {},
    val onAllLanes: (collapse: Boolean) -> Unit = {},
    val onShown: (Set<String>) -> Unit = {},
    val onAddWithFiles: (DraftTask, List<org.ananthan.notes.ui.files.PickedFile>) -> Unit = { d, _ -> },
    val onCapture: (String, CapturedImage?) -> Unit = { _, _ -> },
    val onAttachImage: (Boolean) -> Unit = {},
    val onNoticeShown: () -> Unit = {},
    val onAttach: (String, List<org.ananthan.notes.ui.files.PickedFile>) -> Unit = { _, _ -> },
    val onRemoveFile: (String, String) -> Unit = { _, _ -> },
    val onCancelUpload: (String) -> Unit = {},
    val onRetryUpload: (String) -> Unit = {},
    val onSharedUsed: () -> Unit = {},
)

/** Text and/or a picture shared into the app from another app, to make a task from. */
class SharedCapture(val text: String, val image: CapturedImage?)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TasksScreen(ui: TasksUi, actions: TasksActions, account: String? = null,
    uploads: List<org.ananthan.notes.files.PendingUpload> = emptyList(), shared: SharedCapture? = null) {
    var openId by rememberSaveable { mutableStateOf<String?>(null) }
    var capturing by rememberSaveable { mutableStateOf(false) }
    val snackbar = remember { androidx.compose.material3.SnackbarHostState() }
    androidx.compose.runtime.LaunchedEffect(ui.notice) { ui.notice?.let { snackbar.showSnackbar(it); actions.onNoticeShown() } }
    androidx.compose.runtime.LaunchedEffect(shared) { if (shared != null) capturing = true }
    var adding by rememberSaveable { mutableStateOf(false) }
    var voice by rememberSaveable { mutableStateOf(false) }
    var filtering by rememberSaveable { mutableStateOf(false) }
    val speech = rememberSpeech { actions.onHeard(it) }
    val all = remember(ui.lanes) { ui.lanes.flatMap { it.tasks } }

    Scaffold(
        snackbarHost = { androidx.compose.material3.SnackbarHost(snackbar) },
        floatingActionButton = {
          Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(12.dp)) {
            androidx.compose.material3.SmallFloatingActionButton(onClick = { capturing = true },
                containerColor = MaterialTheme.colorScheme.secondaryContainer, contentColor = MaterialTheme.colorScheme.onSecondaryContainer) {
                Icon(Icons.Outlined.AutoAwesome, "Make a task from text or a screenshot")
            }
            ExtendedFloatingActionButton(
                onClick = { voice = true; speech.start() },
                containerColor = MaterialTheme.colorScheme.primary, contentColor = MaterialTheme.colorScheme.onPrimary,
                shape = RoundedCornerShape(50), icon = { Icon(Icons.Outlined.Mic, null) }, text = { Text("Speak") },
            )
          }
        },
    ) { padding ->
        PullToRefreshBox(isRefreshing = ui.refreshing, onRefresh = actions.onRefresh, modifier = Modifier.padding(padding)) {
            LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(start = 22.dp, end = 22.dp, bottom = 110.dp)) {
                item { Header(ui, account, actions.onSettings) }
                item { StatusBanners(ui.session == SessionState.Expired, ui.offline, ui.pending, actions.onSignIn, Modifier.padding(top = 12.dp)) }
                item { QuickAdd(onAdd = { actions.onAdd(DraftTask(it)) }, onDetails = { adding = true }, onMic = { voice = true; speech.start() }) }
                item {
                    FilterBar(ui, onFilter = { filtering = true }, onAll = actions.onAllLanes)
                }
                ui.lanes.forEach { lane ->
                    val folded = lane.key in ui.collapsed
                    item(key = "h-${lane.key}") { LaneHeader(lane, folded, ui.todayKey) { actions.onToggleLane(lane.key) } }
                    if (!folded) item(key = "l-${lane.key}") {
                        RowGroup(lane.tasks) { t -> TaskRow(t, onToggle = { actions.onToggle(t.id, it) }, onOpen = { openId = t.id }) }
                    }
                }
                if (ui.loaded && ui.lanes.isEmpty()) item {
                    if (ui.shown.isEmpty()) EmptyState(Icons.Outlined.TaskAlt, "Nothing on your plate", "Add a task above, or tap Speak and say what you need to do.")
                    else EmptyState(Icons.Outlined.FilterList, "Nothing in these groups", "Change the filter to see your other tasks.")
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
        files = open.files.map { it.toItem(open.id) },
        uploads = uploads.filter { it.targetId == open.id },
        onAddFiles = { actions.onAttach(open.id, it) },
        onRemoveFile = { actions.onRemoveFile(open.id, it.id) },
        onCancelUpload = actions.onCancelUpload,
        onRetryUpload = actions.onRetryUpload,
    )
    if (filtering) FilterSheet(ui.options, ui.shown, onShown = actions.onShown, onDismiss = { filtering = false })
    if (adding) TaskSheet(task = null, onDismiss = { adding = false }, onSave = { actions.onAddWithFiles(it.toDraft(), it.files); adding = false },
        onAddFiles = {})
    if (capturing) CaptureSheet(ui.thinking, ui.review, initialText = shared?.text.orEmpty(), initialImage = shared?.image,
        onCapture = actions.onCapture, onAttachImage = actions.onAttachImage,
        onEditDraft = actions.onEditDraft, onRemoveDraft = actions.onRemoveDraft,
        onSave = { actions.onSaveDrafts(); capturing = false; actions.onSharedUsed() },
        onDismiss = { capturing = false; actions.onDismissReview(); actions.onSharedUsed() })
    if (voice) VoiceSheet(speech, ui.thinking, ui.review,
        onDismiss = { voice = false; speech.cancel(); actions.onDismissReview() },
        onEditDraft = actions.onEditDraft, onRemoveDraft = actions.onRemoveDraft,
        onSave = { actions.onSaveDrafts(); voice = false })
}

@Composable
private fun Header(ui: TasksUi, account: String?, onSettings: () -> Unit) {
    val now = remember { LocalDateTime.now() }
    Row(Modifier.statusBarsPadding().padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(now.format(DateTimeFormatter.ofPattern("EEEE, d MMMM")).uppercase(), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
            Text(greeting(now.hour), style = MaterialTheme.typography.headlineSmall)
            val open = ui.lanes.filter { it.kind != Lane.Kind.Done }.sumOf { it.tasks.size }
            Text(buildAnnotatedString {
                append("${ui.openToday} due today · ")
                if (ui.overdue > 0) withStyle(SpanStyle(color = MaterialTheme.colorScheme.error)) { append("${ui.overdue} overdue") } else append("0 overdue")
                append(" · $open open")
            }, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Surface(onClick = onSettings, shape = CircleShape, color = MaterialTheme.colorScheme.surfaceContainerLowest,
            border = BorderStroke(1.5.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.6f)), modifier = Modifier.size(40.dp)) {
            Box(contentAlignment = Alignment.Center) {
                Text((account?.firstOrNull() ?: 'A').uppercase(), style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary)
            }
        }
    }
}

/** Filter button (says what it shows) and fold/open all. */
@Composable
private fun FilterBar(ui: TasksUi, onFilter: () -> Unit, onAll: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().padding(top = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        val label = when (ui.shown.size) {
            0 -> "All groups"
            1 -> ui.options.firstOrNull { it.key in ui.shown }?.title ?: "1 group"
            else -> "${ui.shown.size} groups"
        }
        FilterChip(selected = ui.shown.isNotEmpty(), onClick = onFilter, label = { Text(label, maxLines = 1) },
            leadingIcon = { Icon(Icons.Outlined.FilterList, null, Modifier.size(18.dp)) },
            trailingIcon = { Icon(Icons.Outlined.ArrowDropDown, null, Modifier.size(18.dp)) })
        Spacer(Modifier.weight(1f))
        val anyOpen = ui.lanes.any { it.key !in ui.collapsed }
        TextButton(onClick = { onAll(anyOpen) }) {
            Icon(if (anyOpen) Icons.Outlined.UnfoldLess else Icons.Outlined.UnfoldMore, null, Modifier.size(18.dp))
            Spacer(Modifier.width(4.dp))
            Text(if (anyOpen) "Collapse all" else "Expand all")
        }
    }
}

/** Tap to fold or open a group. */
@Composable
private fun LaneHeader(lane: Lane, folded: Boolean, today: String, onToggle: () -> Unit) {
    val turn by animateFloatAsState(if (folded) -90f else 0f, label = "chevron")
    val overdue = if (lane.kind == Lane.Kind.Done) 0 else lane.tasks.count { it.dueDay != null && it.dueDay < today }
    Row(Modifier.fillMaxWidth().padding(top = 8.dp).clip(RoundedCornerShape(10.dp)).clickable(onClick = onToggle)
        .semantics { stateDescription = if (folded) "Collapsed" else "Expanded" }.padding(vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically) {
        Icon(Icons.Outlined.ExpandMore, if (folded) "Expand ${lane.title}" else "Collapse ${lane.title}", Modifier.size(20.dp).rotate(turn),
            tint = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.width(6.dp))
        Icon(when (lane.kind) { Lane.Kind.Mine -> Icons.Outlined.Sell; Lane.Kind.Linked -> Icons.Outlined.Link; Lane.Kind.None -> Icons.Outlined.Inbox; Lane.Kind.Done -> Icons.Outlined.TaskAlt },
            null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.primary)
        Spacer(Modifier.width(8.dp))
        Text(lane.title, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
        if (overdue > 0) Text("$overdue overdue", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.error, modifier = Modifier.padding(end = 8.dp))
        Text("${lane.tasks.size}", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.outline)
    }
}

/** Pick the groups to see. Saved as you tick, and kept after the app closes. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun FilterSheet(options: List<LaneOption>, shown: Set<String>, onShown: (Set<String>) -> Unit, onDismiss: () -> Unit) {
    ModalBottomSheet(onDismissRequest = onDismiss, containerColor = MaterialTheme.colorScheme.background) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).navigationBarsPadding().padding(bottom = 12.dp)) {
            Row(Modifier.padding(horizontal = 22.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("Show groups", style = MaterialTheme.typography.headlineSmall)
                    Text("Your choice stays until you change it.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                TextButton(onClick = { onShown(emptySet()) }, enabled = shown.isNotEmpty()) { Text("Show all") }
            }
            val sections = listOf(Lane.Kind.Mine to "MY GROUPS", Lane.Kind.Linked to "LINKED", Lane.Kind.None to null)
            sections.forEach { (kind, title) ->
                val list = options.filter { it.kind == kind }
                if (list.isEmpty()) return@forEach
                if (title != null) Text(title, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(start = 22.dp, top = 14.dp, bottom = 2.dp))
                list.forEach { o ->
                    val checked = shown.isEmpty() || o.key in shown
                    Row(Modifier.fillMaxWidth().toggleable(checked, role = Role.Checkbox) {
                        // From "all": unticking one means "all but this one"
                        val base = if (shown.isEmpty()) options.map { x -> x.key }.toSet() else shown
                        val next = if (it) base + o.key else base - o.key
                        onShown(if (next.size == options.size) emptySet() else next)
                    }.padding(horizontal = 12.dp, vertical = 2.dp), verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(checked = checked, onCheckedChange = null, modifier = Modifier.padding(10.dp))
                        Text(o.title, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text("${o.open}", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.outline, modifier = Modifier.padding(end = 10.dp))
                    }
                }
            }
        }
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
        modifier = Modifier.fillMaxWidth().padding(top = 12.dp).height(52.dp),
    )
}

