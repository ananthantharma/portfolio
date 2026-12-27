package org.ananthan.notes.ui.remember

import android.graphics.BitmapFactory
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Notes
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.AttachFile
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material.icons.outlined.PushPin
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.SearchOff
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.ananthan.notes.api.RememberFileDto
import org.ananthan.notes.remember.ParkedItem
import org.ananthan.notes.remember.remoteFiles
import org.ananthan.notes.ui.common.BigPicture
import org.ananthan.notes.ui.common.Composer
import org.ananthan.notes.ui.common.EmptyState
import org.ananthan.notes.ui.common.Field
import org.ananthan.notes.ui.common.Frame
import org.ananthan.notes.ui.common.FrameTop
import org.ananthan.notes.ui.common.LineButton
import org.ananthan.notes.ui.common.ListRow
import org.ananthan.notes.ui.common.MainButton
import org.ananthan.notes.ui.common.Say
import org.ananthan.notes.ui.common.Sheet
import org.ananthan.notes.ui.common.SwipeAct
import org.ananthan.notes.ui.common.Swipeable
import org.ananthan.notes.ui.common.TopTool
import org.ananthan.notes.ui.common.framed
import org.ananthan.notes.ui.common.smallPicture
import org.ananthan.notes.ui.files.FileRow
import org.ananthan.notes.ui.files.fileIcon
import org.ananthan.notes.ui.tasks.SearchTop

class RememberActions(
    val onAddNote: (String) -> Unit = {},
    val onAddPicture: (ByteArray) -> Unit = {},
    val onEdit: (String, String) -> Unit = { _, _ -> },
    val onDelete: (String) -> Unit = {},
    val onUndo: () -> Unit = {},
    val onUndoShown: () -> Unit = {},
    val onNoticeShown: () -> Unit = {},
    val onMakeTask: (ParkedItem) -> Unit = {},
    val onRefresh: () -> Unit = {},
    val picture: suspend (ParkedItem) -> String? = { it.imagePath },
    val onOpenFile: (ParkedItem, RememberFileDto) -> Unit = { _, _ -> },
)

/** Remember: park a note, a photo or a picture in a tap or two; swipe right to make a task, left to delete. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RememberScreen(ui: RememberUi, a: RememberActions, startText: String = "", taskSheet: @Composable () -> Unit = {}) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val snackbar = remember { SnackbarHostState() }
    val field = remember { FocusRequester() }
    val list = rememberLazyListState()
    var text by rememberSaveable { mutableStateOf(startText) }
    var showing by rememberSaveable { mutableStateOf<String?>(null) }
    var searching by rememberSaveable { mutableStateOf(false) }
    var query by rememberSaveable { mutableStateOf("") }
    var refreshing by remember { mutableStateOf(false) }

    // Camera: straight to the camera app; the photo is parked the moment it's taken
    var shot by rememberSaveable { mutableStateOf<String?>(null) }
    val camera = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { ok ->
        val file = shot?.let(::File)
        if (ok && file != null) scope.launch {
            withContext(Dispatchers.IO) { runCatching { file.readBytes() }.getOrNull().also { file.delete() } }?.let(a.onAddPicture)
        }
    }
    val gallery = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(10)) { uris ->
        scope.launch { uris.forEach { u -> readBytes(ctx, u)?.let(a.onAddPicture) } }
    }
    fun takePhoto() {
        val dir = File(ctx.cacheDir, "camera").apply { mkdirs() }
        val file = File(dir, "photo-${System.currentTimeMillis()}.jpg")
        shot = file.path
        runCatching { camera.launch(FileProvider.getUriForFile(ctx, ctx.packageName + ".files", file)) }
    }

    LaunchedEffect(ui.undo) {
        if (ui.undo == null) return@LaunchedEffect
        val r = snackbar.showSnackbar("Deleted", actionLabel = "Undo", duration = SnackbarDuration.Short)
        if (r == SnackbarResult.ActionPerformed) a.onUndo() else a.onUndoShown()
    }
    LaunchedEffect(ui.notice) { ui.notice?.let { snackbar.showSnackbar(it); a.onNoticeShown() } }
    // What you just parked comes in at the top: show it
    val newest = ui.items.firstOrNull()?.id
    var seen by remember { mutableStateOf(newest) }
    LaunchedEffect(newest) { if (newest != seen) { seen = newest; list.animateScrollToItem(0) } }
    val park = { if (text.isNotBlank()) { a.onAddNote(text); text = "" } }
    val shown = remember(ui.items, query) { ui.items.filter { it.matches(query) } }
    BackHandler(searching) { searching = false; query = "" }

    Frame(
        top = {
            if (searching) SearchTop(query, { query = it }, "Search what you parked") { searching = false; query = "" }
            else FrameTop("Remember", line = AnnotatedString(if (ui.items.isEmpty()) "Park it, sort it later" else "${ui.items.size} waiting · swipe for a task or to delete")) {
                if (ui.items.isNotEmpty()) TopTool(Icons.Outlined.Search, "Search", { searching = true })
            }
        },
        foot = {
            Composer(text, { text = it }, "Something to remember", onSend = park, field = Modifier.focusRequester(field), lines = 6,
                lead = { IconButton({ runCatching { field.requestFocus() } }, Modifier.size(44.dp)) { Icon(Icons.Outlined.Add, "Write a note", Modifier.size(22.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant) } }) {
                IconButton({ gallery.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }, Modifier.size(44.dp)) {
                    Icon(Icons.Outlined.Image, "Park a picture", Modifier.size(21.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                IconButton({ takePhoto() }, Modifier.size(44.dp)) {
                    Box(Modifier.size(32.dp).clip(RoundedCornerShape(10.dp)).background(MaterialTheme.colorScheme.primary), contentAlignment = Alignment.Center) {
                        Icon(Icons.Outlined.PhotoCamera, "Take a photo", Modifier.size(19.dp), tint = MaterialTheme.colorScheme.onPrimary)
                    }
                }
            }
        },
        snackbar = snackbar,
    ) { bottom ->
        PullToRefreshBox(refreshing, onRefresh = { refreshing = true; a.onRefresh(); scope.launch { delay(900); refreshing = false } }) {
            LazyColumn(Modifier.fillMaxSize(), list, contentPadding = PaddingValues(top = 8.dp, bottom = bottom + 12.dp)) {
                if (ui.items.isEmpty()) item(key = "empty") { EmptyState(Icons.Outlined.PushPin, "All clear", "Type a note below or take a photo. You can also share to Remember from any app.") }
                else if (shown.isEmpty()) item(key = "none") { EmptyState(Icons.Outlined.SearchOff, "Nothing found", "Nothing you parked matches “${query.trim()}”.") }
                items(shown, key = { it.id }) { item -> ParkedRow(item, a, onOpen = { showing = item.id }, Modifier.animateItem()) }
            }
        }
    }

    ui.items.firstOrNull { it.id == showing }?.let { item ->
        DetailSheet(item, a, onMakeTask = { showing = null; a.onMakeTask(item) }, onDelete = { showing = null; a.onDelete(item.id) }, onDismiss = { showing = null })
    }
    taskSheet()
}

/** Whether a search finds it: by its words or by the names of its files. */
internal fun ParkedItem.matches(query: String): Boolean {
    val words = query.trim().lowercase().split(Regex("\\s+")).filter { it.isNotEmpty() }
    if (words.isEmpty()) return true
    val all = (text + " " + remoteFiles().joinToString(" ") { it.name }).lowercase()
    return words.all { it in all }
}

private fun ParkedItem.hasPicture() = imagePath != null || remoteFiles().any { it.isPicture }

/** What to call it when there are no words on it. */
private fun ParkedItem.label(): String = text.trim().ifEmpty { if (hasPicture()) "Photo" else remoteFiles().firstOrNull()?.name ?: "Note" }

@Composable
private fun ParkedRow(item: ParkedItem, a: RememberActions, onOpen: () -> Unit, modifier: Modifier) {
    val c = MaterialTheme.colorScheme
    val files = item.remoteFiles().count { !it.isPicture }
    Swipeable(
        right = SwipeAct("Make task", Icons.Outlined.TaskAlt, c.primary, c.onPrimary, stays = true) { a.onMakeTask(item) }, // leaves once the task is saved
        left = SwipeAct("Delete", Icons.Outlined.DeleteOutline, c.errorContainer, c.onErrorContainer) { a.onDelete(item.id) },
        modifier = modifier,
    ) {
        ListRow(item.label(), lines = 2, height = 56.dp, onClick = onOpen, lead = { Thumb(item, a) },
            line = listOfNotNull(ago(item.createdAt), if (files > 0) "$files file${if (files > 1) "s" else ""}" else null, if (item.serverId == null) "not synced yet" else null).joinToString(" · "))
    }
}

/** The item's picture, or a mark for a note or a file. */
@Composable
private fun Thumb(item: ParkedItem, a: RememberActions) {
    val c = MaterialTheme.colorScheme
    val bmp = smallPicture(if (item.hasPicture()) "parked ${item.id} ${item.imagePath}" else null) { readPicture(item, a, 132) }
    Box(Modifier.size(40.dp).then(if (bmp != null) Modifier.framed(11.dp) else Modifier.clip(RoundedCornerShape(11.dp))).background(c.surfaceVariant), contentAlignment = Alignment.Center) {
        if (bmp != null) Image(bmp, null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
        else Icon(if (item.hasPicture()) Icons.Outlined.Image else if (item.remoteFiles().isNotEmpty()) Icons.Outlined.AttachFile else Icons.AutoMirrored.Outlined.Notes, null, Modifier.size(20.dp), tint = c.primary)
    }
}

private suspend fun readPicture(item: ParkedItem, a: RememberActions, maxPx: Int): ImageBitmap? =
    a.picture(item)?.let { path -> withContext(Dispatchers.IO) { decodeSampled(path, maxPx)?.asImageBitmap() } }

private fun decodeSampled(path: String, maxPx: Int): android.graphics.Bitmap? {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(path, bounds)
    if (bounds.outWidth <= 0) return null
    var sample = 1
    while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= maxPx) sample *= 2
    return BitmapFactory.decodeFile(path, BitmapFactory.Options().apply { inSampleSize = sample })
}

private suspend fun readBytes(ctx: android.content.Context, uri: Uri): ByteArray? = withContext(Dispatchers.IO) {
    runCatching { ctx.contentResolver.openInputStream(uri)?.use { it.readBytes() } }.getOrNull()
}

internal fun ago(at: Long, now: Long = System.currentTimeMillis()): String {
    val s = maxOf(0L, (now - at) / 1000)
    return when {
        s < 60 -> "just now"
        s < 3600 -> "${s / 60}m ago"
        s < 86400 -> "${s / 3600}h ago"
        s < 7 * 86400 -> "${s / 86400}d ago"
        else -> java.time.Instant.ofEpochMilli(at).atZone(java.time.ZoneId.systemDefault()).toLocalDate()
            .format(java.time.format.DateTimeFormatter.ofPattern("d MMM"))
    }
}

/** One item: the picture full width, the words (edit in place), the website's files, and what to do with it. */
@Composable
private fun DetailSheet(item: ParkedItem, a: RememberActions, onMakeTask: () -> Unit, onDelete: () -> Unit, onDismiss: () -> Unit) {
    var text by rememberSaveable(item.id) { mutableStateOf(item.text) }
    val save = { if (text.trim() != item.text) a.onEdit(item.id, text) }
    Sheet({ save(); onDismiss() }) { DetailBody(item, a, text, { text = it }, { save(); onMakeTask() }, onDelete) }
}

@Composable
internal fun ColumnScope.DetailBody(item: ParkedItem, a: RememberActions, text: String, onText: (String) -> Unit, onMakeTask: () -> Unit, onDelete: () -> Unit) {
    val large by produceState<ImageBitmap?>(null, item.id, item.imagePath) { value = if (item.hasPicture()) readPicture(item, a, 1600) else null }
    large?.let { bmp ->
        BigPicture(bmp, tallest = 420.dp)
    }
    Field(text, onText, Modifier.fillMaxWidth(), placeholder = { Text("Add words") }, minLines = if (item.hasPicture()) 1 else 3, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
    val first = item.remoteFiles().firstOrNull { it.isPicture }
    item.remoteFiles().filter { it != first }.forEach { f -> FileRow(fileIcon(f.mime, f.name), f.name, "", onClick = { a.onOpenFile(item, f) }) }
    Text(ago(item.createdAt).replaceFirstChar { it.uppercase() } + if (item.serverId == null) " · not synced yet" else " · on the website too",
        style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 10.dp, bottom = 14.dp))
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        LineButton(onDelete, danger = true) { Say("Delete", Icons.Outlined.DeleteOutline) }
        MainButton(onMakeTask, Modifier.weight(1f)) { Say("Make a task", Icons.Outlined.TaskAlt) }
    }
}
