package org.ananthan.notes.ui.page

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.widget.Toast
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.PagerState
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AddTask
import androidx.compose.material.icons.outlined.AttachFile
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.EditNote
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.OpenInBrowser
import androidx.compose.material.icons.outlined.OutlinedFlag
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material.icons.outlined.StarBorder
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material.icons.rounded.Flag
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.net.toUri
import java.time.OffsetDateTime
import java.time.format.DateTimeFormatter
import kotlinx.coroutines.launch
import org.ananthan.notes.api.DraftTask
import org.ananthan.notes.html.HtmlText
import org.ananthan.notes.tasks.TaskEntity
import org.ananthan.notes.ui.common.AddButton
import org.ananthan.notes.ui.common.EmptyState
import org.ananthan.notes.ui.common.Frame
import org.ananthan.notes.ui.common.FrameTop
import org.ananthan.notes.ui.common.MainButton
import org.ananthan.notes.ui.common.Menu
import org.ananthan.notes.ui.common.MenuRow
import org.ananthan.notes.ui.common.Say
import org.ananthan.notes.ui.common.Sheet
import org.ananthan.notes.ui.common.SoftButton
import org.ananthan.notes.ui.common.TopTool
import org.ananthan.notes.ui.files.FilesList
import org.ananthan.notes.ui.files.PickedFile
import org.ananthan.notes.ui.files.rememberFilePicker
import org.ananthan.notes.ui.files.toItem
import org.ananthan.notes.ui.tasks.SheetIntro
import org.ananthan.notes.ui.tasks.TaskForm
import org.ananthan.notes.ui.tasks.TaskRow
import org.ananthan.notes.ui.tasks.TaskSheet
import org.ananthan.notes.ui.tasks.toDraft
import org.ananthan.notes.ui.theme.tones

data class PageActions(
    val onBack: () -> Unit,
    val onOpenPage: (String) -> Unit,
    /** Null until the phone editor is available. */
    val onEdit: ((key: String) -> Unit)? ,
    val onStar: () -> Unit,
    val onFlag: () -> Unit,
    val onRetry: () -> Unit,
    val onTaskDone: (String, Boolean) -> Unit,
    val onAttach: (List<PickedFile>) -> Unit = {},
    val onRemoveFile: (String) -> Unit = {},
    val onCancelUpload: (String) -> Unit = {},
    val onRetryUpload: (String) -> Unit = {},
    val onReloadFiles: () -> Unit = {},
    val onNoticeShown: () -> Unit = {},
    val onTaskEdit: (String, TaskForm) -> Unit = { _, _ -> },
    val onTaskItem: (String, String, Boolean) -> Unit = { _, _, _ -> },
    val onTaskNewItem: (String, String) -> Unit = { _, _ -> },
    val onAddTask: (DraftTask, TabView?) -> Unit = { _, _ -> },
)

private val updatedFormat = DateTimeFormatter.ofPattern("d MMM yyyy")

internal fun updatedLabel(iso: String?): String? =
    iso?.let { runCatching { "Updated " + OffsetDateTime.parse(it).toLocalDate().format(updatedFormat) }.getOrNull() }

/** Parses a website tab colour ("#rrggbb"); white and unknown colours give null. */
internal fun tabColor(hex: String?): Color? {
    val h = hex?.removePrefix("#")?.takeIf { it.length == 6 } ?: return null
    if (h.equals("ffffff", true)) return null
    return h.toLongOrNull(16)?.let { Color(0xFF000000 or it) }
}

@Composable
fun PageScreen(ui: PageUi, pageId: String, dark: Boolean, a: PageActions, textZoom: Int = 100) {
    val ctx = LocalContext.current
    val haptic = LocalHapticFeedback.current
    val c = MaterialTheme.colorScheme
    val pager = rememberPagerState { ui.tabs.size.coerceAtLeast(1) }
    var menu by remember { mutableStateOf(false) }
    var showFiles by rememberSaveable { mutableStateOf(false) }
    var openTask by rememberSaveable { mutableStateOf<String?>(null) }
    var addingTask by rememberSaveable { mutableStateOf(false) }
    val current = ui.tabs.getOrNull(pager.currentPage)
    val snackbar = remember { SnackbarHostState() }
    LaunchedEffect(ui.notice) { ui.notice?.let { snackbar.showSnackbar(it); a.onNoticeShown() } }

    Frame(
        top = {
            FrameTop("", onBack = a.onBack) {
                if (ui.status == PageStatus.Ready) {
                    val count = ui.files.size + ui.uploads.size
                    Box {
                        TopTool(Icons.Outlined.AttachFile, if (count > 0) "Files ($count)" else "Files", { showFiles = true })
                        if (count > 0) Text("$count", style = MaterialTheme.typography.labelSmall, color = c.onPrimaryContainer, fontSize = 10.sp, lineHeight = 14.sp,
                            modifier = Modifier.align(Alignment.TopEnd).padding(top = 5.dp, end = 3.dp).clip(RoundedCornerShape(7.dp)).background(c.primaryContainer).padding(horizontal = 4.dp).clearAndSetSemantics {})
                    }
                    TopTool(if (ui.starred) Icons.Rounded.Star else Icons.Outlined.StarBorder, if (ui.starred) "Unstar" else "Star",
                        { haptic.performHapticFeedback(HapticFeedbackType.LongPress); a.onStar() }, tint = if (ui.starred) MaterialTheme.tones.star else c.onSurfaceVariant)
                    TopTool(if (ui.flagged) Icons.Rounded.Flag else Icons.Outlined.OutlinedFlag, if (ui.flagged) "Remove flag" else "Flag",
                        { haptic.performHapticFeedback(HapticFeedbackType.LongPress); a.onFlag() }, tint = if (ui.flagged) MaterialTheme.tones.high else c.onSurfaceVariant)
                }
                Box {
                    TopTool(Icons.Outlined.MoreVert, "More", { menu = true })
                    Menu(menu, { menu = false }) {
                        if (ui.status == PageStatus.Ready) MenuRow("Add a task to this note", Icons.Outlined.AddTask) { menu = false; addingTask = true }
                        MenuRow("Open on website", Icons.Outlined.OpenInBrowser) {
                            menu = false
                            runCatching { CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(ctx, "https://www.ananthan.org/notes?pageId=$pageId".toUri()) }
                        }
                        if (current != null) {
                            MenuRow("Share text", Icons.Outlined.Share) { menu = false; shareText(ctx, ui.title, HtmlText.plain(current.html)) }
                            MenuRow("Copy text", Icons.Outlined.ContentCopy) { menu = false; copyText(ctx, HtmlText.plain(current.html)) }
                        }
                    }
                }
            }
        },
        floating = { val edit = a.onEdit; if (current != null && edit != null) AddButton(Icons.Outlined.Edit, "Edit", { edit(current.key) }) },
        snackbar = snackbar,
    ) {
        when (ui.status) {
            PageStatus.Loading -> PageBones()
            PageStatus.NotOnPhone -> Message("This page isn't on your phone yet", "Connect to the internet to open it. Once opened, it stays readable offline.", "Try again", a.onRetry)
            PageStatus.Gone -> Message("This page isn't on the website any more", "It may have been deleted or moved to another account.", "Back", a.onBack)
            PageStatus.Ready -> Column(Modifier.fillMaxSize()) {
                Text(ui.title, style = MaterialTheme.typography.headlineMedium, maxLines = 3, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(start = 20.dp, end = 20.dp, top = 16.dp).semantics { heading() })
                Row(Modifier.padding(start = 20.dp, end = 20.dp, top = 3.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    updatedLabel(ui.updatedAt)?.let { Text(it, style = MaterialTheme.typography.labelMedium, color = c.onSurfaceVariant) }
                    if (ui.offline) {
                        Icon(Icons.Outlined.CloudOff, null, Modifier.padding(start = 10.dp).size(14.dp), tint = c.onSurfaceVariant)
                        Text("Phone copy", style = MaterialTheme.typography.labelMedium, color = c.onSurfaceVariant, modifier = Modifier.padding(start = 5.dp))
                    }
                    if (ui.refreshing) CircularProgressIndicator(Modifier.padding(start = 10.dp).size(12.dp), strokeWidth = 1.5.dp)
                }
                if (ui.tasks.isNotEmpty()) LinkedTasks(ui.tasks, a.onTaskDone) { openTask = it }
                if (ui.tabs.size > 1) TabPills(ui.tabs, pager)
                HorizontalPager(pager, Modifier.fillMaxSize(), beyondViewportPageCount = 1) { i ->
                    val tab = ui.tabs.getOrNull(i)
                    if (tab == null || HtmlText.plain(tab.html).isBlank() && !tab.html.contains("<img", true)) {
                        EmptyState(Icons.Outlined.EditNote, "Nothing here yet", if (tab?.editable == true) "Tap the pencil to start writing." else "This tab is empty.")
                    } else HtmlView(tab.html, dark, textZoom, a.onOpenPage, Modifier.fillMaxSize())
                }
            }
        }
    }
    if (showFiles) Sheet({ showFiles = false }, scrolls = false) { PageFilesBody(ui, a, rememberFilePicker(a.onAttach)) }
    val task = ui.tasks.firstOrNull { it.id == openTask }
    if (task != null) TaskSheet(task, onDismiss = { openTask = null }, onSave = { a.onTaskEdit(task.id, it); openTask = null }, onToggleDone = { a.onTaskDone(task.id, it) },
        onToggleItem = { key, done -> a.onTaskItem(task.id, key, done) }, onAddItem = { a.onTaskNewItem(task.id, it) }, files = task.files.map { it.toItem(task.id) })
    if (addingTask) TaskSheet(null, onDismiss = { addingTask = false }, onSave = { a.onAddTask(it.toDraft(), current.takeIf { ui.tabs.size > 1 }); addingTask = false }, linkTitle = ui.title)
}

/** The note's tabs as small pills; the open one stays in view. */
@Composable
private fun TabPills(tabs: List<TabView>, pager: PagerState) {
    val scope = rememberCoroutineScope()
    val list = rememberLazyListState()
    LaunchedEffect(pager.currentPage) { list.animateScrollToItem((pager.currentPage - 1).coerceAtLeast(0)) }
    LazyRow(state = list, contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth().padding(top = 6.dp, bottom = 8.dp).selectableGroup()) {
        itemsIndexed(tabs, key = { _, t -> t.key }) { i, t ->
            val on = pager.currentPage == i
            val c = MaterialTheme.colorScheme
            Surface(selected = on, onClick = { scope.launch { pager.animateScrollToPage(i) } }, modifier = Modifier.height(34.dp), shape = RoundedCornerShape(10.dp),
                color = if (on) c.primaryContainer else Color.Transparent, contentColor = if (on) c.onPrimaryContainer else c.onSurfaceVariant) {
                Row(Modifier.padding(horizontal = 11.dp), verticalAlignment = Alignment.CenterVertically) {
                    tabColor(t.color)?.let { Box(Modifier.padding(end = 7.dp).size(8.dp).background(it, CircleShape)) }
                    Text(t.title.ifBlank { "Tab ${i + 1}" }, style = MaterialTheme.typography.labelLarge, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 180.dp))
                    if (t.flagged) Icon(Icons.Outlined.Flag, "Flagged", Modifier.padding(start = 6.dp).size(14.dp), tint = MaterialTheme.tones.high)
                }
            }
        }
    }
}

/** What the page's files sheet shows. */
@Composable
fun ColumnScope.PageFilesBody(ui: PageUi, a: PageActions, pick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    SheetIntro("Files", "Kept in your Google Drive, the same files as on the website.")
    if (ui.filesOffline) Row(Modifier.fillMaxWidth().padding(bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(Icons.Outlined.CloudOff, null, Modifier.size(16.dp), tint = c.onSurfaceVariant)
        Text("Can't load the list offline.", style = MaterialTheme.typography.bodyMedium, color = c.onSurfaceVariant, modifier = Modifier.weight(1f).padding(start = 8.dp))
        TextButton(onClick = a.onReloadFiles) { Text("Retry") }
    }
    Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState())) {
        FilesList(ui.files.map { it.toItem() }, ui.uploads, { a.onRemoveFile(it.id) }, a.onCancelUpload, a.onRetryUpload)
        if (ui.files.isEmpty() && ui.uploads.isEmpty() && !ui.filesOffline) Text("No files yet.", style = MaterialTheme.typography.bodyMedium, color = c.onSurfaceVariant)
    }
    MainButton(pick, Modifier.fillMaxWidth().padding(top = 14.dp)) { Say("Add a file", Icons.Outlined.AttachFile) }
    if (ui.uploads.isNotEmpty()) Text("New files upload when you're online, even if you leave this page.", style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant, modifier = Modifier.padding(top = 8.dp))
}

/** Tasks that belong to this note, open ones first: one line until you ask for them. */
@Composable
private fun LinkedTasks(tasks: List<TaskEntity>, onDone: (String, Boolean) -> Unit, onOpen: (String) -> Unit) {
    val c = MaterialTheme.colorScheme
    var open by rememberSaveable { mutableStateOf(false) }
    val left = tasks.count { !it.done }
    val turn by animateFloatAsState(if (open) 180f else 0f, label = "chevron")
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp).clip(RoundedCornerShape(12.dp)).background(c.surfaceVariant).animateContentSize()) {
        Row(Modifier.fillMaxWidth().clickable { open = !open }.heightIn(min = 40.dp).padding(start = 12.dp, end = 10.dp).semantics { stateDescription = if (open) "Expanded" else "Collapsed" }, verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Outlined.TaskAlt, null, Modifier.size(17.dp), tint = c.primary)
            Text(if (left == 0) "All ${tasks.size} tasks done" else if (left == 1) "1 open task" else "$left open tasks", style = MaterialTheme.typography.labelLarge, modifier = Modifier.weight(1f).padding(start = 9.dp))
            Icon(Icons.Outlined.ExpandMore, null, Modifier.size(20.dp).rotate(turn), tint = c.onSurfaceVariant)
        }
        if (open) tasks.forEach { t -> TaskRow(t, onToggle = { onDone(t.id, it) }, onOpen = { onOpen(t.id) }) }
    }
}

/** The page's shape while it comes from the website. */
@Composable
private fun PageBones() {
    val bar = MaterialTheme.colorScheme.surfaceContainerHighest
    Column(Modifier.fillMaxSize().padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Box(Modifier.fillMaxWidth(0.7f).height(20.dp).clip(RoundedCornerShape(6.dp)).background(bar))
        Box(Modifier.fillMaxWidth(0.35f).height(11.dp).clip(RoundedCornerShape(5.dp)).background(bar))
        listOf(1f, 0.92f, 0.97f, 0.6f, 0f, 0.95f, 0.88f, 0.4f).forEach { w -> Box(Modifier.fillMaxWidth(w).height(12.dp).clip(RoundedCornerShape(5.dp)).background(bar.copy(alpha = 0.7f))) }
    }
}

@Composable
private fun Message(title: String, body: String, button: String, onClick: () -> Unit) {
    Column(Modifier.fillMaxSize().padding(32.dp), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
        Text(title, style = MaterialTheme.typography.titleLarge, textAlign = TextAlign.Center)
        Text(body, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center, modifier = Modifier.widthIn(max = 320.dp).padding(top = 6.dp, bottom = 18.dp))
        SoftButton(onClick) { Say(button) }
    }
}

private fun shareText(ctx: Context, title: String, text: String) {
    val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_SUBJECT, title).putExtra(Intent.EXTRA_TEXT, "$title\n\n$text")
    ctx.startActivity(Intent.createChooser(send, "Share page"))
}

private fun copyText(ctx: Context, text: String) {
    (ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("Note", text))
    Toast.makeText(ctx, "Copied", Toast.LENGTH_SHORT).show()
}
