package org.ananthan.notes.ui.page

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.widget.Toast
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.OpenInBrowser
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material.icons.outlined.Star
import androidx.compose.material.icons.outlined.StarBorder
import androidx.compose.material.icons.outlined.OutlinedFlag
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.PrimaryScrollableTabRow
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import org.ananthan.notes.ui.files.toItem
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.outlined.AttachFile
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import kotlinx.coroutines.launch
import org.ananthan.notes.html.HtmlText
import org.ananthan.notes.tasks.TaskEntity
import org.ananthan.notes.ui.tasks.TaskRow
import java.time.OffsetDateTime
import java.time.format.DateTimeFormatter

data class PageActions(
    val onBack: () -> Unit,
    val onOpenPage: (String) -> Unit,
    /** Null until the phone editor is available. */
    val onEdit: ((key: String) -> Unit)? ,
    val onStar: () -> Unit,
    val onFlag: () -> Unit,
    val onRetry: () -> Unit,
    val onTaskDone: (String, Boolean) -> Unit,
    val onAttach: (List<org.ananthan.notes.ui.files.PickedFile>) -> Unit = {},
    val onRemoveFile: (String) -> Unit = {},
    val onCancelUpload: (String) -> Unit = {},
    val onRetryUpload: (String) -> Unit = {},
    val onReloadFiles: () -> Unit = {},
    val onNoticeShown: () -> Unit = {},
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

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PageScreen(ui: PageUi, pageId: String, dark: Boolean, a: PageActions, textZoom: Int = 100) {
    val ctx = LocalContext.current
    val haptic = LocalHapticFeedback.current
    val pager = rememberPagerState { ui.tabs.size.coerceAtLeast(1) }
    val scope = rememberCoroutineScope()
    var menu by remember { mutableStateOf(false) }
    var showFiles by rememberSaveable { mutableStateOf(false) }
    val current = ui.tabs.getOrNull(pager.currentPage)
    val snackbar = remember { androidx.compose.material3.SnackbarHostState() }
    androidx.compose.runtime.LaunchedEffect(ui.notice) { ui.notice?.let { snackbar.showSnackbar(it); a.onNoticeShown() } }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = { androidx.compose.material3.SnackbarHost(snackbar) },
        topBar = {
            TopAppBar(
                title = {},
                navigationIcon = { IconButton(onClick = a.onBack) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Back") } },
                actions = {
                    if (ui.status == PageStatus.Ready) {
                        val count = ui.files.size + ui.uploads.size
                        IconButton(onClick = { showFiles = true }) {
                            androidx.compose.material3.BadgedBox(badge = { if (count > 0) androidx.compose.material3.Badge { Text("$count") } }) {
                                Icon(Icons.Outlined.AttachFile, if (count > 0) "Files ($count)" else "Files", tint = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                        IconButton(onClick = { haptic.performHapticFeedback(HapticFeedbackType.LongPress); a.onStar() }) {
                            Icon(if (ui.starred) Icons.Outlined.Star else Icons.Outlined.StarBorder, if (ui.starred) "Unstar" else "Star",
                                tint = if (ui.starred) Color(0xFFD9A441) else MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        IconButton(onClick = { haptic.performHapticFeedback(HapticFeedbackType.LongPress); a.onFlag() }) {
                            Icon(if (ui.flagged) Icons.Outlined.Flag else Icons.Outlined.OutlinedFlag, if (ui.flagged) "Remove flag" else "Flag",
                                tint = if (ui.flagged) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                    Box {
                        IconButton(onClick = { menu = true }) { Icon(Icons.Outlined.MoreVert, "More") }
                        DropdownMenu(menu, onDismissRequest = { menu = false }) {
                            DropdownMenuItem(text = { Text("Open on website") }, leadingIcon = { Icon(Icons.Outlined.OpenInBrowser, null) }, onClick = {
                                menu = false
                                runCatching { CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(ctx, "https://www.ananthan.org/notes?pageId=$pageId".toUri()) }
                            })
                            if (current != null) {
                                DropdownMenuItem(text = { Text("Share text") }, leadingIcon = { Icon(Icons.Outlined.Share, null) }, onClick = {
                                    menu = false; shareText(ctx, ui.title, HtmlText.plain(current.html))
                                })
                                DropdownMenuItem(text = { Text("Copy text") }, leadingIcon = { Icon(Icons.Outlined.ContentCopy, null) }, onClick = {
                                    menu = false; copyText(ctx, HtmlText.plain(current.html))
                                })
                            }
                        }
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.background),
            )
        },
        floatingActionButton = {
            val edit = a.onEdit
            if (current?.editable == true && edit != null) {
                FloatingActionButton(onClick = { edit(current.key) }, containerColor = MaterialTheme.colorScheme.primary,
                    contentColor = MaterialTheme.colorScheme.onPrimary) { Icon(Icons.Outlined.Edit, "Edit") }
            }
        },
    ) { pad ->
        Column(Modifier.padding(pad).fillMaxSize()) {
            when (ui.status) {
                PageStatus.Loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                PageStatus.NotOnPhone -> Message("This page isn't on your phone yet", "Connect to the internet to open it. Once opened, it stays readable offline.", "Try again", a.onRetry)
                PageStatus.Gone -> Message("This page isn't on the website any more", "It may have been deleted or moved to another account.", "Back", a.onBack)
                PageStatus.Ready -> {
                    Column(Modifier.padding(horizontal = 20.dp)) {
                        Text(ui.title, style = MaterialTheme.typography.headlineSmall, maxLines = 3, overflow = TextOverflow.Ellipsis)
                        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 4.dp)) {
                            updatedLabel(ui.updatedAt)?.let { Text(it, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                            if (ui.offline) {
                                Spacer(Modifier.width(10.dp))
                                Icon(Icons.Outlined.CloudOff, null, Modifier.size(14.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                                Text(" Phone copy", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            if (ui.refreshing) {
                                Spacer(Modifier.width(10.dp)); CircularProgressIndicator(Modifier.size(12.dp), strokeWidth = 1.5.dp)
                            }
                        }
                    }
                    if (ui.tasks.isNotEmpty()) LinkedTasks(ui.tasks, a.onTaskDone)
                    if (ui.tabs.size > 1) {
                        PrimaryScrollableTabRow(selectedTabIndex = pager.currentPage, edgePadding = 12.dp, containerColor = MaterialTheme.colorScheme.background,
                            modifier = Modifier.padding(top = 6.dp)) {
                            ui.tabs.forEachIndexed { i, t ->
                                Tab(selected = pager.currentPage == i, onClick = { scope.launch { pager.animateScrollToPage(i) } }, text = {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        tabColor(t.color)?.let { Box(Modifier.size(8.dp).background(it, CircleShape)); Spacer(Modifier.width(6.dp)) }
                                        Text(t.title.ifBlank { "Tab ${i + 1}" }, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        if (t.flagged) Icon(Icons.Outlined.Flag, "Flagged", Modifier.padding(start = 4.dp).size(12.dp), tint = MaterialTheme.colorScheme.error)
                                    }
                                })
                            }
                        }
                    } else Spacer(Modifier.height(8.dp))
                    HorizontalPager(pager, Modifier.fillMaxSize(), beyondViewportPageCount = 1) { i ->
                        val tab = ui.tabs.getOrNull(i)
                        if (tab == null || HtmlText.plain(tab.html).isBlank() && !tab.html.contains("<img", true)) {
                            Box(Modifier.fillMaxSize().padding(top = 48.dp), contentAlignment = Alignment.TopCenter) {
                                Text("This tab is empty", color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        } else {
                            HtmlView(tab.html, dark, textZoom, a.onOpenPage, Modifier.fillMaxSize())
                        }
                    }
                }
            }
        }
    }
    if (showFiles) PageFilesSheet(ui, a) { showFiles = false }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PageFilesSheet(ui: PageUi, a: PageActions, onDismiss: () -> Unit) {
    val pick = org.ananthan.notes.ui.files.rememberFilePicker(a.onAttach)
    androidx.compose.material3.ModalBottomSheet(onDismissRequest = onDismiss, containerColor = MaterialTheme.colorScheme.background) {
        PageFilesBody(ui, a, pick)
    }
}

/** What the page's files sheet shows. */
@Composable
fun PageFilesBody(ui: PageUi, a: PageActions, pick: () -> Unit) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp).navigationBarsPadding().padding(bottom = 16.dp)) {
            Text("Files", style = MaterialTheme.typography.headlineSmall)
            Text("Kept in your Google Drive, the same files as on the website.", style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 2.dp, bottom = 14.dp))
            if (ui.filesOffline) {
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(bottom = 10.dp)) {
                    Icon(Icons.Outlined.CloudOff, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text("  Can't load the list offline.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f))
                    androidx.compose.material3.TextButton(onClick = a.onReloadFiles) { Text("Retry") }
                }
            }
            Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState())) {
                org.ananthan.notes.ui.files.FilesList(ui.files.map { it.toItem() }, ui.uploads, { a.onRemoveFile(it.id) }, a.onCancelUpload, a.onRetryUpload)
                if (ui.files.isEmpty() && ui.uploads.isEmpty() && !ui.filesOffline) Text("No files yet.", color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(vertical = 12.dp))
            }
            FilledTonalButton(onClick = pick, modifier = Modifier.fillMaxWidth().padding(top = 14.dp).height(48.dp)) {
                Icon(Icons.Outlined.AttachFile, null, Modifier.size(18.dp)); Spacer(Modifier.width(8.dp)); Text("Add file")
            }
            if (ui.uploads.isNotEmpty()) Text("New files upload when you're online, even if you leave this page.",
                style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 8.dp))
        }
}

@Composable
private fun LinkedTasks(tasks: List<TaskEntity>, onDone: (String, Boolean) -> Unit) {
    var open by rememberSaveable { mutableStateOf(false) }
    val shown = if (open) tasks else tasks.take(2)
    Surface(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), shape = RoundedCornerShape(16.dp),
        color = MaterialTheme.colorScheme.surfaceContainerLow, tonalElevation = 0.dp) {
        Column(Modifier.padding(vertical = 4.dp)) {
            Row(Modifier.fillMaxWidth().padding(start = 14.dp, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Outlined.TaskAlt, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.primary)
                Text("  TASKS · ${tasks.count { !it.done }} open", style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f))
                if (tasks.size > 2) IconButton(onClick = { open = !open }, Modifier.size(36.dp)) {
                    Icon(if (open) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore, if (open) "Show fewer" else "Show all ${tasks.size}")
                }
            }
            shown.forEach { t -> TaskRow(t, onToggle = { onDone(t.id, it) }, onOpen = {}) }
        }
    }
}

@Composable
private fun Message(title: String, body: String, button: String, onClick: () -> Unit) {
    Column(Modifier.fillMaxSize().padding(32.dp), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
        Text(title, style = MaterialTheme.typography.titleLarge, textAlign = TextAlign.Center)
        Text(body, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center, modifier = Modifier.padding(top = 8.dp, bottom = 20.dp))
        FilledTonalButton(onClick = onClick) { Text(button) }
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
