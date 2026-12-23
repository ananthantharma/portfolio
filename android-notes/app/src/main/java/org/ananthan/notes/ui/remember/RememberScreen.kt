package org.ananthan.notes.ui.remember

import android.graphics.BitmapFactory
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.AttachFile
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.EditNote
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SmallFloatingActionButton
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.material3.Surface
import androidx.compose.material3.SwipeToDismissBox
import androidx.compose.material3.SwipeToDismissBoxValue
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.material3.rememberSwipeToDismissBoxState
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
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.ananthan.notes.api.RememberFileDto
import org.ananthan.notes.remember.ParkedItem
import org.ananthan.notes.remember.remoteFiles
import java.io.File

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

/** Remember: park a photo, a picture or a note in a tap or two; swipe right to make a task, left to delete. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RememberScreen(ui: RememberUi, a: RememberActions, startOpen: Boolean = false, taskSheet: @Composable () -> Unit = {}) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val snackbar = remember { SnackbarHostState() }
    var open by rememberSaveable { mutableStateOf(startOpen) }
    var writing by rememberSaveable { mutableStateOf(false) }
    var showing by remember { mutableStateOf<String?>(null) }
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
    LaunchedEffect(ui.notice) {
        ui.notice?.let { snackbar.showSnackbar(it); a.onNoticeShown() }
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = { SnackbarHost(snackbar) },
        floatingActionButton = {
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                AnimatedVisibility(open, enter = fadeIn() + scaleIn(initialScale = 0.8f), exit = fadeOut() + scaleOut(targetScale = 0.8f)) {
                    Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        QuickAdd("Camera", Icons.Outlined.PhotoCamera) { open = false; takePhoto() }
                        QuickAdd("Picture", Icons.Outlined.Image) {
                            open = false; gallery.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                        }
                        QuickAdd("Note", Icons.Outlined.EditNote) { open = false; writing = true }
                    }
                }
                val turn by animateFloatAsState(if (open) 45f else 0f, label = "plus")
                FloatingActionButton(onClick = { open = !open }, containerColor = MaterialTheme.colorScheme.primary,
                    contentColor = MaterialTheme.colorScheme.onPrimary, shape = CircleShape) {
                    Icon(Icons.Outlined.Add, if (open) "Close" else "Park something", Modifier.rotate(turn))
                }
            }
        },
    ) { pad ->
        PullToRefreshBox(refreshing, onRefresh = { refreshing = true; a.onRefresh(); scope.launch { kotlinx.coroutines.delay(900); refreshing = false } },
            modifier = Modifier.padding(pad).fillMaxSize()) {
            LazyColumn(contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 120.dp), verticalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.fillMaxSize()) {
                item(key = "header") { Header(ui.items.size) }
                if (ui.items.isEmpty()) item(key = "empty") { Empty() }
                items(ui.items, key = { it.id }) { item ->
                    SwipeRow(item, a, onOpen = { showing = item.id }, modifier = Modifier.animateItem())
                }
            }
        }
        if (open) Box(Modifier.fillMaxSize().clickable(interactionSource = null, indication = null) { open = false })
    }

    if (writing) NoteSheet(onSave = { a.onAddNote(it); writing = false }, onDismiss = { writing = false })
    ui.items.firstOrNull { it.id == showing }?.let { item ->
        DetailSheet(item, a, onMakeTask = { showing = null; a.onMakeTask(item) }, onDelete = { showing = null; a.onDelete(item.id) },
            onDismiss = { showing = null })
    }
    taskSheet()
}

@Composable
private fun Header(count: Int) {
    Column(Modifier.statusBarsPadding().padding(top = 12.dp, bottom = 6.dp)) {
        Text("PARK IT, SORT IT LATER", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
        Text("Remember", style = MaterialTheme.typography.headlineSmall)
        Text(if (count == 0) "Nothing waiting" else "$count waiting · swipe right for a task, left to delete",
            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun Empty() {
    Column(Modifier.fillMaxWidth().padding(top = 80.dp, start = 24.dp, end = 24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Text("All clear", style = MaterialTheme.typography.titleMedium)
        Text("Tap + to park a photo, a picture or a note. You can also share to Remember from any app.",
            style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = androidx.compose.ui.text.style.TextAlign.Center, modifier = Modifier.padding(top = 6.dp))
    }
}

@Composable
private fun QuickAdd(label: String, icon: androidx.compose.ui.graphics.vector.ImageVector, onClick: () -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Surface(shape = RoundedCornerShape(8.dp), color = MaterialTheme.colorScheme.surfaceContainerLowest, shadowElevation = 2.dp) {
            Text(label, style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp))
        }
        Spacer(Modifier.width(10.dp))
        SmallFloatingActionButton(onClick = onClick, containerColor = MaterialTheme.colorScheme.primaryContainer,
            contentColor = MaterialTheme.colorScheme.onPrimaryContainer, modifier = Modifier.size(48.dp)) { Icon(icon, label) }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SwipeRow(item: ParkedItem, a: RememberActions, onOpen: () -> Unit, modifier: Modifier = Modifier) {
    val state = rememberSwipeToDismissBoxState(confirmValueChange = { v ->
        when (v) {
            SwipeToDismissBoxValue.EndToStart -> { a.onDelete(item.id); true }
            SwipeToDismissBoxValue.StartToEnd -> { a.onMakeTask(item); false } // springs back; leaves once the task is saved
            else -> false
        }
    }, positionalThreshold = { it * 0.35f })
    SwipeToDismissBox(state, modifier = modifier, backgroundContent = {
        val toTask = state.dismissDirection == SwipeToDismissBoxValue.StartToEnd
        val color = if (toTask) MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.errorContainer
        Row(Modifier.fillMaxSize().clip(RoundedCornerShape(16.dp)).background(color).padding(horizontal = 20.dp),
            horizontalArrangement = if (toTask) Arrangement.Start else Arrangement.End, verticalAlignment = Alignment.CenterVertically) {
            if (toTask) {
                Icon(Icons.Outlined.TaskAlt, null, tint = MaterialTheme.colorScheme.onSecondaryContainer)
                Text("  Make task", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSecondaryContainer)
            } else {
                Text("Delete  ", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onErrorContainer)
                Icon(Icons.Outlined.DeleteOutline, null, tint = MaterialTheme.colorScheme.onErrorContainer)
            }
        }
    }) {
        Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(MaterialTheme.colorScheme.surfaceContainerLowest)
            .clickable(onClick = onOpen).padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
            Thumb(item, a, 52)
            Column(Modifier.weight(1f).padding(start = 12.dp)) {
                Text(item.text.ifBlank { if (item.imagePath != null || item.remoteFiles().any { it.isPicture }) "Photo" else item.remoteFiles().firstOrNull()?.name ?: "Note" },
                    style = MaterialTheme.typography.bodyMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                val files = item.remoteFiles().count { !it.isPicture }
                Text(listOfNotNull(ago(item.createdAt), if (files > 0) "$files file${if (files > 1) "s" else ""}" else null,
                    if (item.serverId == null) "not synced yet" else null).joinToString(" · "),
                    style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 2.dp))
            }
        }
    }
}

/** The item's picture, or a note mark. */
@Composable
private fun Thumb(item: ParkedItem, a: RememberActions, sizeDp: Int) {
    val hasPicture = item.imagePath != null || item.remoteFiles().any { it.isPicture }
    val bmp = if (hasPicture) loadPicture(item, a, sizeDp * 3) else null
    Box(Modifier.size(sizeDp.dp).clip(RoundedCornerShape(12.dp)).background(MaterialTheme.colorScheme.secondaryContainer.copy(alpha = 0.6f)),
        contentAlignment = Alignment.Center) {
        if (bmp != null) Image(bmp, null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
        else Icon(if (hasPicture) Icons.Outlined.Image else if (item.remoteFiles().isNotEmpty()) Icons.Outlined.AttachFile else Icons.Outlined.EditNote, null,
            tint = MaterialTheme.colorScheme.onSecondaryContainer)
    }
}

@Composable
private fun loadPicture(item: ParkedItem, a: RememberActions, maxPx: Int): ImageBitmap? {
    var bmp by remember(item.id, item.imagePath) { mutableStateOf<ImageBitmap?>(null) }
    LaunchedEffect(item.id, item.imagePath) {
        val path = a.picture(item) ?: return@LaunchedEffect
        bmp = withContext(Dispatchers.IO) { decodeSampled(path, maxPx)?.asImageBitmap() }
    }
    return bmp
}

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

/** A note in one step: the keyboard is up, Done parks it. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun NoteSheet(onSave: (String) -> Unit, onDismiss: () -> Unit) {
    var text by rememberSaveable { mutableStateOf("") }
    val focus = remember { FocusRequester() }
    ModalBottomSheet(onDismissRequest = { if (text.isNotBlank()) onSave(text) else onDismiss() },
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = MaterialTheme.colorScheme.background) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 16.dp).imePadding()) {
            OutlinedTextField(text, { text = it }, Modifier.fillMaxWidth().heightIn(min = 96.dp).focusRequester(focus),
                placeholder = { Text("What do you want to remember?") },
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Done),
                keyboardActions = KeyboardActions(onDone = { if (text.isNotBlank()) onSave(text) }))
            Row(Modifier.fillMaxWidth().padding(top = 10.dp), horizontalArrangement = Arrangement.End) {
                Button(onClick = { onSave(text) }, enabled = text.isNotBlank()) { Text("Park it") }
            }
        }
    }
    LaunchedEffect(Unit) { runCatching { focus.requestFocus() } }
}

/** One item: the picture full width, the words (edit in place), the website's files, and what to do with it. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DetailSheet(item: ParkedItem, a: RememberActions, onMakeTask: () -> Unit, onDelete: () -> Unit, onDismiss: () -> Unit) {
    var text by remember(item.id) { mutableStateOf(item.text) }
    val save = { if (text.trim() != item.text) a.onEdit(item.id, text) }
    ModalBottomSheet(onDismissRequest = { save(); onDismiss() }, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = MaterialTheme.colorScheme.background) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp).navigationBarsPadding().padding(bottom = 16.dp).imePadding()
            .verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            val hasPicture = item.imagePath != null || item.remoteFiles().any { it.isPicture }
            if (hasPicture) loadPicture(item, a, 1600)?.let { bmp ->
                Image(bmp, "Picture", Modifier.fillMaxWidth().heightIn(max = 420.dp).clip(RoundedCornerShape(16.dp)), contentScale = ContentScale.Fit)
            }
            OutlinedTextField(text, { text = it }, Modifier.fillMaxWidth().heightIn(min = 72.dp), placeholder = { Text("Add words") },
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
            val files = item.remoteFiles().filter { !it.isPicture || !hasPicture || it != item.remoteFiles().first { f -> f.isPicture } }
            files.forEach { f ->
                Surface(onClick = { a.onOpenFile(item, f) }, shape = RoundedCornerShape(12.dp), color = MaterialTheme.colorScheme.surfaceContainerLowest) {
                    Row(Modifier.fillMaxWidth().padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Outlined.AttachFile, null, tint = MaterialTheme.colorScheme.primary)
                        Text(f.name, Modifier.weight(1f).padding(start = 10.dp), maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
            Text(ago(item.createdAt) + if (item.serverId == null) " · not synced yet" else " · on the website too",
                style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Button(onClick = { save(); onMakeTask() }, Modifier.weight(1f)) {
                    Icon(Icons.Outlined.TaskAlt, null, Modifier.size(18.dp)); Text("  Make task")
                }
                OutlinedButton(onClick = onDelete, Modifier.weight(1f)) {
                    Icon(Icons.Outlined.DeleteOutline, null, Modifier.size(18.dp)); Text("  Delete")
                }
            }
        }
    }
}
