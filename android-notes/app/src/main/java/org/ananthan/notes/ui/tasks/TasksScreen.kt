package org.ananthan.notes.ui.tasks

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.ArrowDropDown
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.FilterList
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.outlined.Link
import androidx.compose.material.icons.outlined.Mic
import androidx.compose.material.icons.outlined.Replay
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.SearchOff
import androidx.compose.material.icons.outlined.Sell
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material.icons.outlined.UnfoldLess
import androidx.compose.material.icons.outlined.UnfoldMore
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material3.Checkbox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import org.ananthan.notes.api.DraftTask
import org.ananthan.notes.auth.SessionState
import org.ananthan.notes.files.PendingUpload
import org.ananthan.notes.tasks.Focus
import org.ananthan.notes.tasks.Lane
import org.ananthan.notes.tasks.LaneOption
import org.ananthan.notes.tasks.TaskEntity
import org.ananthan.notes.tasks.focusCounts
import org.ananthan.notes.tasks.narrow
import org.ananthan.notes.ui.common.AccountButton
import org.ananthan.notes.ui.common.Chip
import org.ananthan.notes.ui.common.ChipLine
import org.ananthan.notes.ui.common.Composer
import org.ananthan.notes.ui.common.EmptyState
import org.ananthan.notes.ui.common.Frame
import org.ananthan.notes.ui.common.FrameTop
import org.ananthan.notes.ui.common.RowBones
import org.ananthan.notes.ui.common.SearchField
import org.ananthan.notes.ui.common.Sheet
import org.ananthan.notes.ui.common.StatusBanners
import org.ananthan.notes.ui.common.SwipeAct
import org.ananthan.notes.ui.common.Swipeable
import org.ananthan.notes.ui.common.TopTool
import org.ananthan.notes.ui.files.PickedFile
import org.ananthan.notes.ui.files.toItem
import org.ananthan.notes.ui.theme.figures
import org.ananthan.notes.ui.theme.tones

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
    /** Proposed tasks that were put away are wanted after all. */
    val onReview: (Review) -> Unit = {},
    val onOpenPage: (String) -> Unit = {},
    val onSignIn: () -> Unit = {},
    val onSettings: () -> Unit = {},
    val onToggleLane: (String) -> Unit = {},
    val onAllLanes: (collapse: Boolean) -> Unit = {},
    val onShown: (Set<String>) -> Unit = {},
    val onAddWithFiles: (DraftTask, List<PickedFile>) -> Unit = { _, _ -> },
    val onCapture: (String, CapturedImage?) -> Unit = { _, _ -> },
    val onAttachImage: (Boolean) -> Unit = {},
    val onNoticeShown: () -> Unit = {},
    val onAttach: (String, List<PickedFile>) -> Unit = { _, _ -> },
    val onRemoveFile: (String, String) -> Unit = { _, _ -> },
    val onCancelUpload: (String) -> Unit = {},
    val onRetryUpload: (String) -> Unit = {},
    val onSharedUsed: () -> Unit = {},
)

/** Text and/or a picture shared into the app from another app, to make a task from. */
class SharedCapture(val text: String, val image: CapturedImage?)

@OptIn(ExperimentalMaterial3Api::class, ExperimentalFoundationApi::class)
@Composable
fun TasksScreen(ui: TasksUi, actions: TasksActions, account: String? = null, uploads: List<PendingUpload> = emptyList(), shared: SharedCapture? = null,
    startSearching: Boolean = false, startQuery: String = "", startFocus: Focus? = null) {
    var openId by rememberSaveable { mutableStateOf<String?>(null) }
    var whenId by rememberSaveable { mutableStateOf<String?>(null) }
    var capturing by rememberSaveable { mutableStateOf(false) }
    var adding by rememberSaveable { mutableStateOf(false) }
    var voice by rememberSaveable { mutableStateOf(false) }
    var filtering by rememberSaveable { mutableStateOf(false) }
    var searching by rememberSaveable { mutableStateOf(startSearching) }
    var query by rememberSaveable { mutableStateOf(startQuery) }
    var focus by rememberSaveable { mutableStateOf(startFocus) }
    var typed by rememberSaveable { mutableStateOf("") }
    var draft by remember { mutableStateOf(TaskForm()) }
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    LaunchedEffect(ui.notice) { ui.notice?.let { snackbar.showSnackbar(it); actions.onNoticeShown() } }
    val pasted = rememberPasted()
    val speech = rememberSpeech { actions.onHeard(it) }
    LaunchedEffect(shared) {
        if (shared != null) {
            // It takes the place of what was open
            voice = false; speech.cancel(); actions.onDismissReview()
            pasted.text = shared.text; pasted.image = shared.image; capturing = true
        }
    }
    val all = remember(ui.lanes) { ui.lanes.flatMap { it.tasks } }
    val today = remember(ui.todayKey) { runCatching { LocalDate.parse(ui.todayKey) }.getOrElse { LocalDate.now() } }
    val counts = remember(ui.lanes, today) { focusCounts(ui.lanes, today) }
    // The last task of a kind got done: back to the whole list
    LaunchedEffect(counts) { if (focus != null && ui.loaded && counts.none { it.first == focus }) focus = null }
    val lanes = remember(ui.lanes, focus, query, today) { narrow(ui.lanes, focus, query, today) }
    val narrowed = focus != null || query.isNotBlank()
    BackHandler(searching) { searching = false; query = "" }

    fun said(text: String, undo: (() -> Unit)? = null) {
        scope.launch {
            snackbar.currentSnackbarData?.dismiss()
            if (snackbar.showSnackbar(text, actionLabel = if (undo == null) null else "Undo", duration = SnackbarDuration.Short) == SnackbarResult.ActionPerformed) undo?.invoke()
        }
    }
    /** Puts a sheet away. What was said, or made of it, isn't on the list yet: one tap brings it back with [reopen]. */
    fun putAway(words: String = "", reopen: () -> Unit) {
        val left = ui.review
        actions.onDismissReview()
        if (left != null) said(if (left.drafts.size == 1) "Task not added" else "${left.drafts.size} tasks not added") { actions.onReview(left); reopen() }
        else if (words.isNotBlank()) said("Not added: ${words.take(60)}") { actions.onHeard(words); reopen() }
    }
    val toggle = { t: TaskEntity, done: Boolean ->
        actions.onToggle(t.id, done)
        said(if (done) "Done: ${t.title.take(60)}" else "Back on the list") { actions.onToggle(t.id, !done) }
    }
    val edit = { t: TaskEntity, form: TaskForm, what: String ->
        val was = t.toForm()
        actions.onEdit(t.id, form)
        said(what) { actions.onEdit(t.id, was) }
    }

    Frame(
        top = {
            if (searching) SearchTop(query, { query = it }) { searching = false; query = "" }
            else FrameTop("Tasks", line = standing(ui)) {
                TopTool(Icons.Outlined.Search, "Search tasks", { searching = true })
                val anyOpen = ui.lanes.any { it.key !in ui.collapsed }
                TopTool(if (anyOpen) Icons.Outlined.UnfoldLess else Icons.Outlined.UnfoldMore, if (anyOpen) "Collapse all" else "Expand all", { actions.onAllLanes(anyOpen) })
                AccountButton(account, actions.onSettings)
            }
        },
        foot = {
            Composer(typed, { typed = it }, "Add a task", onSend = { if (typed.isNotBlank()) { actions.onAdd(DraftTask(typed.trim())); typed = "" } },
                lead = { IconButton({ draft = draft.copy(title = typed.ifBlank { draft.title }); typed = ""; adding = true }, Modifier.size(44.dp)) { Icon(Icons.Outlined.Tune, "Add with details", Modifier.size(20.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant) } }) {
                IconButton({ capturing = true }, Modifier.size(44.dp)) { Icon(Icons.Outlined.AutoAwesome, "Make a task from text or a screenshot", Modifier.size(20.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant) }
                IconButton({ voice = true; speech.start() }, Modifier.size(44.dp)) {
                    Box(Modifier.size(32.dp).clip(RoundedCornerShape(10.dp)).background(MaterialTheme.colorScheme.primary), contentAlignment = Alignment.Center) {
                        Icon(Icons.Outlined.Mic, "Speak tasks", Modifier.size(19.dp), tint = MaterialTheme.colorScheme.onPrimary)
                    }
                }
            }
        },
        snackbar = snackbar,
    ) { bottom ->
        PullToRefreshBox(isRefreshing = ui.refreshing, onRefresh = actions.onRefresh) {
            LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(top = 6.dp, bottom = bottom + 12.dp)) {
                item(key = "status") { StatusBanners(ui.session == SessionState.Expired, ui.offline, ui.pending, actions.onSignIn) }
                item(key = "chips") { Chips(ui, counts, focus, onFilter = { filtering = true }) { focus = if (focus == it) null else it } }
                lanes.forEach { lane ->
                    val folded = !narrowed && lane.key in ui.collapsed
                    stickyHeader(key = "h-${lane.key}") { LaneHeader(lane, folded, ui.todayKey, Modifier.animateItem()) { actions.onToggleLane(lane.key) } }
                    if (!folded) items(lane.tasks, key = { "t-${it.id}" }) { t ->
                        TaskSwipe(t, onDone = { toggle(t, !t.done) }, onWhen = { whenId = t.id }, Modifier.animateItem()) {
                            TaskRow(t, onToggle = { toggle(t, it) }, onOpen = { openId = t.id }, onHold = { whenId = t.id }, today = today)
                        }
                    }
                }
                if (!ui.loaded && ui.lanes.isEmpty()) item(key = "bones") { RowBones(8) }
                if (ui.loaded && lanes.isEmpty()) item(key = "empty") {
                    if (query.isNotBlank()) EmptyState(Icons.Outlined.SearchOff, "Nothing found", "No task here matches “${query.trim()}”.")
                    else if (ui.shown.isEmpty()) EmptyState(Icons.Outlined.TaskAlt, "Nothing on your plate", "Add a task below, or tap the microphone and say what you need to do.")
                    else EmptyState(Icons.Outlined.FilterList, "Nothing in these groups", "Change the filter to see your other tasks.")
                }
            }
        }
    }

    val open = all.firstOrNull { it.id == openId }
    if (open != null) TaskSheet(
        task = open,
        onDismiss = { openId = null },
        onSave = { edit(open, it, "Saved"); openId = null },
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
    val moving = all.firstOrNull { it.id == whenId }
    if (moving != null) WhenSheet(
        task = moving,
        onDue = { day -> whenId = null; edit(moving, moving.toForm().copy(dueDay = day), if (day == null) "No date" else "Due ${(dueLabel(day, today) ?: day).removePrefix("Overdue · ")}") },
        onPriority = { p -> actions.onEdit(moving.id, moving.toForm().copy(priority = p)) },
        onOpen = { whenId = null; openId = moving.id },
        onDone = { whenId = null; toggle(moving, !moving.done) },
        onDismiss = { whenId = null },
    )
    if (filtering) FilterSheet(ui.options, ui.shown, onShown = actions.onShown, onDismiss = { filtering = false })
    if (adding) TaskSheet(task = null, onDismiss = { adding = false }, onSave = { actions.onAddWithFiles(it.toDraft(), it.files); draft = TaskForm(); adding = false }, onAddFiles = {}, draft = draft, onDraft = { draft = it })
    if (capturing) CaptureSheet(ui.thinking, ui.review, pasted, onCapture = actions.onCapture, onAttachImage = actions.onAttachImage,
        onEditDraft = actions.onEditDraft, onRemoveDraft = actions.onRemoveDraft,
        onSave = { actions.onSaveDrafts(); capturing = false; pasted.clear(); actions.onSharedUsed() },
        onDismiss = { capturing = false; actions.onSharedUsed(); putAway { capturing = true } })
    if (voice) VoiceSheet(speech, ui.thinking, ui.review,
        onDismiss = { voice = false; speech.cancel(); putAway(speech.partial) { voice = true } },
        onEditDraft = actions.onEditDraft, onRemoveDraft = actions.onRemoveDraft,
        onSave = { actions.onSaveDrafts(); voice = false })
}

/** "3 due today · 1 overdue · 14 open", late ones in red. */
@Composable
private fun standing(ui: TasksUi): AnnotatedString {
    val open = ui.lanes.filter { it.kind != Lane.Kind.Done }.sumOf { it.tasks.size }
    val late = MaterialTheme.colorScheme.error
    return buildAnnotatedString {
        if (!ui.loaded && ui.lanes.isEmpty()) return@buildAnnotatedString
        append("$open open")
        if (ui.openToday > 0) append(" · ${ui.openToday} due today")
        if (ui.overdue > 0) { append(" · "); withStyle(SpanStyle(color = late)) { append("${ui.overdue} overdue") } }
    }
}

/** The whole top line becomes the search. */
@Composable
fun SearchTop(query: String, onQuery: (String) -> Unit, hint: String = "Search tasks", onClose: () -> Unit) {
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { if (query.isEmpty()) runCatching { focus.requestFocus() } }
    Row(Modifier.statusBarsPadding().fillMaxWidth().heightIn(min = 56.dp).padding(start = 4.dp, end = 14.dp), verticalAlignment = Alignment.CenterVertically) {
        TopTool(Icons.AutoMirrored.Outlined.ArrowBack, "Close the search", onClose, tint = MaterialTheme.colorScheme.onSurface)
        SearchField(query, onQuery, hint, Modifier.weight(1f).focusRequester(focus), behind = MaterialTheme.colorScheme.surface)
    }
}

/** The group filter (says what it shows; remembered), then quick ways to narrow the list. */
@Composable
private fun Chips(ui: TasksUi, counts: List<Pair<Focus, Int>>, focus: Focus?, onFilter: () -> Unit, onFocus: (Focus) -> Unit) {
    val groups = when (ui.shown.size) {
        0 -> "All groups"
        1 -> ui.options.firstOrNull { it.key in ui.shown }?.title ?: "1 group"
        else -> "${ui.shown.size} groups"
    }
    ChipLine(Modifier.padding(vertical = 6.dp)) {
        Chip(ui.shown.isNotEmpty(), onFilter, groups, Modifier.widthIn(max = 220.dp), icon = Icons.Outlined.FilterList, more = Icons.Outlined.ArrowDropDown)
        counts.forEach { (f, n) ->
            Chip(focus == f, { onFocus(f) }, f.label, count = n, ink = if (focus == f) null else if (f == Focus.Overdue) MaterialTheme.colorScheme.error else null)
        }
    }
}

/** Swipe right: done. Swipe left: when. */
@Composable
private fun TaskSwipe(t: TaskEntity, onDone: () -> Unit, onWhen: () -> Unit, modifier: Modifier, content: @Composable () -> Unit) {
    val c = MaterialTheme.colorScheme
    Swipeable(
        right = SwipeAct(if (t.done) "Not done" else "Done", if (t.done) Icons.Outlined.Replay else Icons.Rounded.Check, c.primary, c.onPrimary, stays = true, run = onDone),
        left = SwipeAct("When", Icons.Outlined.CalendarMonth, MaterialTheme.tones.dueSoft, MaterialTheme.tones.due, stays = true, run = onWhen),
        modifier = modifier, content = content,
    )
}

/** Tap to fold or open a group. It stays at the top while you scroll through it. */
@Composable
private fun LaneHeader(lane: Lane, folded: Boolean, today: String, modifier: Modifier, onToggle: () -> Unit) {
    val turn by animateFloatAsState(if (folded) -90f else 0f, label = "chevron")
    val overdue = if (lane.kind == Lane.Kind.Done) 0 else lane.tasks.count { it.dueDay != null && it.dueDay < today }
    val c = MaterialTheme.colorScheme
    Row(modifier.fillMaxWidth().background(c.surface).clickable(onClick = onToggle)
        .semantics { heading(); stateDescription = if (folded) "Collapsed" else "Expanded" }.heightIn(min = 38.dp).padding(start = 13.dp, end = 16.dp, top = 4.dp),
        verticalAlignment = Alignment.CenterVertically) {
        Icon(Icons.Outlined.ExpandMore, if (folded) "Expand ${lane.title}" else "Collapse ${lane.title}", Modifier.size(20.dp).rotate(turn), tint = c.outline)
        Icon(when (lane.kind) { Lane.Kind.Mine -> Icons.Outlined.Sell; Lane.Kind.Linked -> Icons.Outlined.Link; Lane.Kind.None -> Icons.Outlined.Inbox; Lane.Kind.Done -> Icons.Outlined.TaskAlt },
            null, Modifier.padding(start = 7.dp).size(16.dp), tint = c.primary)
        Text(lane.title, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(start = 9.dp).weight(1f))
        if (overdue > 0) Text("$overdue overdue", style = MaterialTheme.typography.labelMedium, color = c.error, modifier = Modifier.padding(end = 10.dp))
        Text("${lane.tasks.size}", style = MaterialTheme.typography.labelMedium.figures, color = c.outline)
    }
}

/** Pick the groups to see. Saved as you tick, and kept after the app closes. */
@Composable
private fun FilterSheet(options: List<LaneOption>, shown: Set<String>, onShown: (Set<String>) -> Unit, onDismiss: () -> Unit) {
    Sheet(onDismiss, "Show groups", "Your choice stays until you change it.", tools = { TextButton(onClick = { onShown(emptySet()) }, enabled = shown.isNotEmpty()) { Text("Show all") } }) { FilterBody(options, shown, onShown) }
}

@Composable
internal fun FilterBody(options: List<LaneOption>, shown: Set<String>, onShown: (Set<String>) -> Unit) {
    val sections = listOf(Lane.Kind.Mine to "My groups", Lane.Kind.Linked to "Linked", Lane.Kind.None to null)
    sections.forEach { (kind, title) ->
        val list = options.filter { it.kind == kind }
        if (list.isEmpty()) return@forEach
        if (title != null) Text(title, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 10.dp, bottom = 2.dp))
        list.forEach { o ->
            val checked = shown.isEmpty() || o.key in shown
            Row(Modifier.fillMaxWidth().toggleable(checked, role = Role.Checkbox) {
                // From "all": unticking one means "all but this one"
                val base = if (shown.isEmpty()) options.map { x -> x.key }.toSet() else shown
                val next = if (it) base + o.key else base - o.key
                onShown(if (next.size == options.size) emptySet() else next)
            }.heightIn(min = 44.dp), verticalAlignment = Alignment.CenterVertically) {
                Checkbox(checked = checked, onCheckedChange = null)
                Text(o.title, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f).padding(start = 12.dp), maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text("${o.open}", style = MaterialTheme.typography.labelMedium.figures, color = MaterialTheme.colorScheme.outline)
            }
        }
    }
}
