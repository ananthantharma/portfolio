package org.ananthan.notes.ui.records

import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.OpenInNew
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material.icons.outlined.Star
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenu
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.rememberModalBottomSheetState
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
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.ananthan.notes.records.Rec
import org.ananthan.notes.records.bool
import org.ananthan.notes.records.str
import org.ananthan.notes.ui.common.accentFor

const val UNSORTED = "Unsorted"

data class BookmarkActions(
    val onSearch: (String) -> Unit = {},
    val onCreate: (JsonObject) -> Unit = {},
    val onUpdate: (String, JsonObject) -> Unit = { _, _ -> },
    val onDelete: (Rec) -> Unit = {},
    val onUndo: () -> Unit = {},
    val onUndoShown: () -> Unit = {},
    val onNoticeShown: () -> Unit = {},
    val onRefresh: () -> Unit = {},
    /** Counted on the website for "Recent" and "Most used". */
    val onOpened: (Rec) -> Unit = {},
    /** Title, description and site name read from a page. */
    val preview: suspend (String) -> JsonObject? = { null },
    /** A site's icon, by its address. */
    val icon: suspend (String) -> ImageBitmap? = { null },
    /** The small preview of a picture bookmark. */
    val thumb: suspend (Rec) -> ImageBitmap? = { null },
)

fun bookmarkSort(f: JsonObject) = f.str("title").orEmpty()
fun bookmarkSearch(f: JsonObject) = (listOf("title", "url", "description", "notes", "category", "siteName").mapNotNull { f.str(it) } +
    tags(f)).joinToString(" ")

fun tags(f: JsonObject): List<String> = (f["tags"] as? JsonArray)?.mapNotNull { (it as? JsonPrimitive)?.content } ?: emptyList()
fun host(url: String?): String? = url?.let { runCatching { Uri.parse(it).host?.removePrefix("www.") }.getOrNull() }?.takeIf { it.isNotBlank() }
fun isWebLink(url: String?) = url != null && Regex("^https?://", RegexOption.IGNORE_CASE).containsMatchIn(url)

/** "All", "Starred", then collections, the fullest first. */
fun collections(all: List<Rec>): List<String> =
    all.groupingBy { it.fields.str("category") ?: UNSORTED }.eachCount().entries.sortedWith(compareByDescending<Map.Entry<String, Int>> { it.value }.thenBy { it.key }).map { it.key }

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BookmarksScreen(ui: RecordsUi, a: BookmarkActions, startAdding: Boolean = false) {
    val ctx = LocalContext.current
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    var filter by rememberSaveable { mutableStateOf<String?>(null) } // null all, "★" starred, else a collection
    var showing by rememberSaveable { mutableStateOf<String?>(null) }
    var adding by rememberSaveable { mutableStateOf(startAdding) }
    var refreshing by remember { mutableStateOf(false) }

    LaunchedEffect(ui.undo) {
        if (ui.undo == null) return@LaunchedEffect
        val r = snackbar.showSnackbar("Bookmark deleted", actionLabel = "Undo", duration = SnackbarDuration.Short)
        if (r == SnackbarResult.ActionPerformed) a.onUndo() else a.onUndoShown()
    }
    LaunchedEffect(ui.notice) { ui.notice?.let { snackbar.showSnackbar(it); a.onNoticeShown() } }

    fun open(rec: Rec) {
        val url = rec.fields.str("url")
        if (isWebLink(url)) {
            runCatching { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
            a.onOpened(rec)
        } else showing = rec.id
    }

    val cols = collections(ui.all)
    val list = ui.shown.filter { r ->
        when (filter) { null -> true; "★" -> r.fields.bool("favorite"); else -> (r.fields.str("category") ?: UNSORTED) == filter }
    }
    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = { SnackbarHost(snackbar) },
        floatingActionButton = {
            FloatingActionButton(onClick = { adding = true }, containerColor = MaterialTheme.colorScheme.primary,
                contentColor = MaterialTheme.colorScheme.onPrimary, shape = CircleShape) { Icon(Icons.Outlined.Add, "Add a bookmark") }
        },
    ) { pad ->
        PullToRefreshBox(refreshing, onRefresh = { refreshing = true; a.onRefresh(); scope.launch { delay(900); refreshing = false } },
            modifier = Modifier.padding(pad).fillMaxSize()) {
            LazyColumn(contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 110.dp), verticalArrangement = Arrangement.spacedBy(6.dp),
                modifier = Modifier.fillMaxSize()) {
                item(key = "header") {
                    ListHeader("SAVED LINKS", "Bookmarks",
                        if (ui.all.isEmpty()) "Nothing saved yet" else "${ui.all.size} saved · tap to open, ⋮ for more")
                    SearchField(ui.query, "Search titles, sites, tags…", a.onSearch)
                    Row(Modifier.horizontalScroll(rememberScrollState()).padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilterChip(filter == null, onClick = { filter = null }, label = { Text("All") })
                        FilterChip(filter == "★", onClick = { filter = "★" }, label = { Text("Starred") },
                            leadingIcon = { Icon(Icons.Outlined.Star, null, Modifier.size(16.dp)) })
                        cols.forEach { c -> FilterChip(filter == c, onClick = { filter = c }, label = { Text(c) }) }
                    }
                }
                if (list.isEmpty()) item(key = "empty") {
                    Text(if (ui.query.isNotBlank() || filter != null) "Nothing matches." else "Tap + to save a link, or share one to Bookmarks from your browser.",
                        style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 40.dp, start = 8.dp))
                }
                items(list, key = { it.id }) { rec ->
                    SwipeToDelete(onDelete = { a.onDelete(rec) }, modifier = Modifier.animateItem()) {
                        BookmarkRow(rec, a, onOpen = { open(rec) }, onMore = { showing = rec.id },
                            onStar = { a.onUpdate(rec.id, JsonObject(mapOf("favorite" to JsonPrimitive(!rec.fields.bool("favorite"))))) })
                    }
                }
            }
        }
    }

    ui.all.firstOrNull { it.id == showing }?.let { rec ->
        BookmarkSheet(rec, cols, a, onOpen = { showing = null; open(rec) }, onDelete = { showing = null; a.onDelete(rec) }, onDismiss = { showing = null })
    }
    if (adding) AddBookmarkSheet(cols, filter?.takeIf { it != "★" }, a, onDismiss = { adding = false })
}

@Composable
private fun BookmarkRow(rec: Rec, a: BookmarkActions, onOpen: () -> Unit, onMore: () -> Unit, onStar: () -> Unit) {
    val f = rec.fields
    val starred = f.bool("favorite")
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(MaterialTheme.colorScheme.surfaceContainerLowest)
        .combinedClickable(onClick = onOpen, onLongClick = onMore).padding(start = 10.dp, top = 6.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        SiteIcon(rec, a, 34)
        Column(Modifier.weight(1f).padding(start = 12.dp)) {
            Text(f.str("title") ?: f.str("url") ?: "Untitled", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium,
                maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(listOfNotNull(if (f.str("kind") == "image") "Picture" else f.str("siteName") ?: host(f.str("url")), f.str("category") ?: UNSORTED,
                if (!rec.synced) "not synced yet" else null).joinToString(" · "),
                style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        IconButton(onClick = onStar) {
            Icon(if (starred) Icons.Outlined.Star else Icons.Outlined.StarOutline, if (starred) "Unstar" else "Star",
                tint = if (starred) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline)
        }
        IconButton(onClick = onMore) { Icon(Icons.Outlined.MoreVert, "More", tint = MaterialTheme.colorScheme.outline) }
    }
}

/** The site's icon (or a picture bookmark's preview), else its first letter on a colour. */
@Composable
private fun SiteIcon(rec: Rec, a: BookmarkActions, sizeDp: Int) {
    val f = rec.fields
    val url = f.str("url")
    val picture = f.str("kind") == "image" && f.bool("hasThumb")
    val bitmap by produceState<ImageBitmap?>(null, rec.serverId, url) {
        value = if (picture) a.thumb(rec) else if (isWebLink(url)) a.icon(url!!) else null
    }
    val shape = RoundedCornerShape(8.dp)
    if (bitmap != null) {
        Image(bitmap!!, null, Modifier.size(sizeDp.dp).clip(shape).background(MaterialTheme.colorScheme.surfaceContainer),
            contentScale = if (picture) ContentScale.Crop else ContentScale.Fit)
    } else {
        val name = f.str("title") ?: host(url) ?: "?"
        Box(Modifier.size(sizeDp.dp).clip(shape).background(accentFor(host(url) ?: name)), contentAlignment = Alignment.Center) {
            Text((host(url) ?: name).take(1).uppercase(), style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun BookmarkSheet(rec: Rec, cols: List<String>, a: BookmarkActions, onOpen: () -> Unit, onDelete: () -> Unit, onDismiss: () -> Unit) {
    val f = rec.fields
    val ctx = LocalContext.current
    val title = remember { mutableStateOf(f.str("title").orEmpty()) }
    val url = remember { mutableStateOf(f.str("url").orEmpty()) }
    val notes = remember { mutableStateOf(f.str("notes").orEmpty()) }
    val tagText = remember { mutableStateOf(tags(f).joinToString(", ")) }
    val collection = remember { mutableStateOf(f.str("category") ?: UNSORTED) }
    fun save() {
        val changes = buildMap<String, JsonElement> {
            if (title.value.trim().isNotEmpty() && title.value.trim() != f.str("title").orEmpty()) put("title", JsonPrimitive(title.value.trim()))
            if (url.value.trim() != f.str("url").orEmpty() && f.str("kind") == null) put("url", JsonPrimitive(url.value.trim()))
            if (notes.value != f.str("notes").orEmpty()) put("notes", JsonPrimitive(notes.value))
            val t = tagText.value.split(',').map { it.trim() }.filter { it.isNotEmpty() }
            if (t != tags(f)) put("tags", JsonArray(t.map(::JsonPrimitive)))
            val c = collection.value.trim().ifEmpty { UNSORTED }
            if (c != (f.str("category") ?: UNSORTED)) put("category", JsonPrimitive(c))
        }
        if (changes.isNotEmpty()) a.onUpdate(rec.id, JsonObject(changes))
    }
    ModalBottomSheet(onDismissRequest = { save(); onDismiss() }, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = MaterialTheme.colorScheme.background) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).imePadding().navigationBarsPadding().padding(bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)) {
            if (f.str("kind") == "image") {
                val big by produceState<ImageBitmap?>(null, rec.serverId) { value = a.thumb(rec) }
                big?.let { Image(it, null, Modifier.fillMaxWidth().heightIn(max = 260.dp).clip(RoundedCornerShape(14.dp)), contentScale = ContentScale.Fit) }
            }
            OutlinedTextField(title.value, { title.value = it }, label = { Text("Title") }, modifier = Modifier.fillMaxWidth())
            if (f.str("kind") == null) OutlinedTextField(url.value, { url.value = it }, label = { Text("Link") }, singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri), modifier = Modifier.fillMaxWidth())
            CollectionField(collection, cols)
            OutlinedTextField(tagText.value, { tagText.value = it }, label = { Text("Tags (comma between)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(notes.value, { notes.value = it }, label = { Text("Notes") }, minLines = 3, modifier = Modifier.fillMaxWidth())
            f.str("description")?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 4) }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = onDelete, modifier = Modifier.weight(1f)) { Icon(Icons.Outlined.DeleteOutline, "Delete") }
                OutlinedButton(onClick = {
                    runCatching { ctx.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain")
                        .putExtra(Intent.EXTRA_SUBJECT, f.str("title")).putExtra(Intent.EXTRA_TEXT, f.str("url")), null)) }
                }, enabled = isWebLink(f.str("url")), modifier = Modifier.weight(1f)) { Icon(Icons.Outlined.Share, "Share") }
                Button(onClick = { save(); onOpen() }, enabled = isWebLink(url.value), modifier = Modifier.weight(2f)) {
                    Icon(Icons.Outlined.OpenInNew, null); Text("  Open")
                }
            }
            Text("Changes save when you close this.", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun CollectionField(state: androidx.compose.runtime.MutableState<String>, cols: List<String>) {
    var open by remember { mutableStateOf(false) }
    ExposedDropdownMenuBox(open, { open = it }) {
        OutlinedTextField(state.value, { state.value = it }, label = { Text("Collection") }, singleLine = true,
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(open) },
            modifier = Modifier.fillMaxWidth().menuAnchor(androidx.compose.material3.ExposedDropdownMenuAnchorType.PrimaryEditable))
        val options = (cols + UNSORTED).distinct().filter { it.contains(state.value, ignoreCase = true) || state.value in cols }
        if (options.isNotEmpty()) ExposedDropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            options.forEach { o -> DropdownMenuItem(text = { Text(o) }, onClick = { state.value = o; open = false }) }
        }
    }
}

/** Paste a link (the clipboard's is filled in), and the title comes from the page. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AddBookmarkSheet(cols: List<String>, collection: String?, a: BookmarkActions, onDismiss: () -> Unit) {
    val ctx = LocalContext.current
    val url = remember { mutableStateOf(clipboardLink(ctx).orEmpty()) }
    val title = remember { mutableStateOf("") }
    val col = remember { mutableStateOf(collection ?: UNSORTED) }
    var titleTouched by remember { mutableStateOf(false) }
    var preview by remember { mutableStateOf<JsonObject?>(null) }
    var star by remember { mutableStateOf(false) }
    LaunchedEffect(url.value) {
        val link = normalise(url.value) ?: return@LaunchedEffect
        delay(500)
        preview = a.preview(link)
        preview?.str("title")?.let { if (!titleTouched) title.value = it }
    }
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = MaterialTheme.colorScheme.background) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp).imePadding().navigationBarsPadding().padding(bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Save a link", style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
                IconButton(onClick = { star = !star }) {
                    Icon(if (star) Icons.Outlined.Star else Icons.Outlined.StarOutline, "Star", tint = if (star) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline)
                }
                IconButton(onClick = onDismiss) { Icon(Icons.Outlined.Close, "Close") }
            }
            OutlinedTextField(url.value, { url.value = it }, label = { Text("Link") }, singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri), modifier = Modifier.fillMaxWidth())
            OutlinedTextField(title.value, { title.value = it; titleTouched = true }, label = { Text("Title") }, singleLine = true,
                placeholder = { Text(host(normalise(url.value)) ?: "") }, modifier = Modifier.fillMaxWidth())
            CollectionField(col, cols)
            preview?.str("description")?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 3) }
            Button(onClick = {
                val link = normalise(url.value) ?: return@Button
                a.onCreate(newBookmark(link, title.value, col.value, star, preview))
                onDismiss()
            }, enabled = normalise(url.value) != null, modifier = Modifier.fillMaxWidth().height(48.dp)) { Text("Save") }
        }
    }
}

/** What the website stores for a new link. */
fun newBookmark(link: String, title: String, collection: String, favorite: Boolean = false, preview: JsonObject? = null): JsonObject =
    JsonObject(buildMap {
        put("url", JsonPrimitive(link))
        put("title", JsonPrimitive(title.trim().ifEmpty { preview?.str("title") ?: host(link) ?: link }))
        put("category", JsonPrimitive(collection.trim().ifEmpty { UNSORTED }))
        put("favorite", JsonPrimitive(favorite))
        preview?.str("description")?.let { put("description", JsonPrimitive(it)) }
        preview?.str("siteName")?.let { put("siteName", JsonPrimitive(it)) }
        preview?.str("image")?.let { put("cover", JsonPrimitive(it)) }
    })

/** A web address from what was typed or shared ("example.com/x" gets https://), or null. */
fun normalise(text: String?): String? {
    val t = text?.trim().orEmpty()
    val found = Regex("https?://\\S+", RegexOption.IGNORE_CASE).find(t)?.value
    if (found != null) return found.trimEnd('.', ',', ')', '"', '\'')
    return if (Regex("^[\\w-]+(\\.[\\w-]+)+(/\\S*)?$").matches(t)) "https://$t" else null
}

private fun clipboardLink(ctx: Context): String? = runCatching {
    val clip = (ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).primaryClip
    clip?.getItemAt(0)?.text?.toString()?.let { t -> Regex("https?://\\S+", RegexOption.IGNORE_CASE).find(t)?.value }
}.getOrNull()

