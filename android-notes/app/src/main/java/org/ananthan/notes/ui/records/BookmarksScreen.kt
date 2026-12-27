package org.ananthan.notes.ui.records

import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.SearchOff
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.StarOutline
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
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.put
import org.ananthan.notes.invoices.fields
import org.ananthan.notes.records.Rec
import org.ananthan.notes.records.bool
import org.ananthan.notes.records.str
import org.ananthan.notes.ui.common.AddButton
import org.ananthan.notes.ui.common.BigPicture
import org.ananthan.notes.ui.common.Chip
import org.ananthan.notes.ui.common.ChipLine
import org.ananthan.notes.ui.common.ChoiceField
import org.ananthan.notes.ui.common.EmptyState
import org.ananthan.notes.ui.common.Frame
import org.ananthan.notes.ui.common.FrameTop
import org.ananthan.notes.ui.common.LineButton
import org.ananthan.notes.ui.common.ListRow
import org.ananthan.notes.ui.common.MainButton
import org.ananthan.notes.ui.common.NotSynced
import org.ananthan.notes.ui.common.Say
import org.ananthan.notes.ui.common.SearchField
import org.ananthan.notes.ui.common.Sheet
import org.ananthan.notes.ui.common.SwipeAct
import org.ananthan.notes.ui.common.Swipeable
import org.ananthan.notes.ui.common.Tick
import org.ananthan.notes.ui.common.Tile
import org.ananthan.notes.ui.common.WordField
import org.ananthan.notes.ui.common.smallPicture
import org.ananthan.notes.ui.remember.matches
import org.ananthan.notes.ui.theme.tones

const val UNSORTED = "Unsorted"
private const val STARRED = "★"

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
fun bookmarkSearch(f: JsonObject) = (listOf("title", "url", "description", "notes", "category", "siteName").mapNotNull { f.str(it) } + tags(f)).joinToString(" ")

fun tags(f: JsonObject): List<String> = (f["tags"] as? JsonArray)?.mapNotNull { (it as? JsonPrimitive)?.content } ?: emptyList()
fun host(url: String?): String? = url?.let { runCatching { Uri.parse(it).host?.removePrefix("www.") }.getOrNull() }?.takeIf { it.isNotBlank() }
fun isWebLink(url: String?) = url != null && Regex("^https?://", RegexOption.IGNORE_CASE).containsMatchIn(url)

private fun JsonObject.collection() = str("category") ?: UNSORTED

/** The collections, the fullest first. */
fun collections(all: List<Rec>): List<String> =
    all.groupingBy { it.fields.collection() }.eachCount().entries.sortedWith(compareByDescending<Map.Entry<String, Int>> { it.value }.thenBy { it.key }).map { it.key }

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BookmarksScreen(ui: RecordsUi, a: BookmarkActions, startAdding: Boolean = false, startWith: String? = null) {
    val ctx = LocalContext.current
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    var filter by rememberSaveable { mutableStateOf<String?>(null) } // null all, STARRED, else a collection
    var showing by rememberSaveable { mutableStateOf(startWith) }
    var adding by rememberSaveable { mutableStateOf(startAdding) }
    // A link you started on waits here when the sheet is swiped away
    var link by rememberSaveable { mutableStateOf("") }
    var title by rememberSaveable { mutableStateOf("") }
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
    val stars = ui.all.count { it.fields.bool("favorite") }
    // The last one of a collection moved or was deleted: back to all of them
    LaunchedEffect(cols, stars) { if (ui.all.isNotEmpty() && (if (filter == STARRED) stars == 0 else filter != null && filter !in cols)) filter = null }
    val shown = ui.shown.filter { r -> when (filter) { null -> true; STARRED -> r.fields.bool("favorite"); else -> r.fields.collection() == filter } }
    val saved = ui.all.size
    Frame(
        top = { FrameTop("Bookmarks", line = AnnotatedString(if (saved == 0) "Links worth keeping" else "$saved saved")) },
        floating = { AddButton(Icons.Outlined.Add, "Add a bookmark", { adding = true }) },
        snackbar = snackbar,
    ) { bottom ->
        Column(Modifier.fillMaxSize()) {
            if (saved > 0) {
                SearchField(ui.query, a.onSearch, "Search titles, sites, tags", Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp))
                ChipLine(Modifier.padding(vertical = 8.dp)) {
                    Chip(filter == null, { filter = null }, "All")
                    if (stars > 0) Chip(filter == STARRED, { filter = if (filter == STARRED) null else STARRED }, "Starred", icon = Icons.Outlined.StarOutline, count = stars)
                    cols.forEach { col -> Chip(filter == col, { filter = if (filter == col) null else col }, col, count = ui.all.count { it.fields.collection() == col }) }
                }
            }
            PullToRefreshBox(refreshing, onRefresh = { refreshing = true; a.onRefresh(); scope.launch { delay(900); refreshing = false } }, modifier = Modifier.weight(1f)) {
                LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(top = if (saved > 0) 0.dp else 8.dp, bottom = bottom + 84.dp)) {
                    if (saved == 0) item(key = "empty") { EmptyState(Icons.Outlined.BookmarkBorder, "Nothing saved yet", "Save a link with the button below, or share a page to Bookmarks from your browser.") }
                    else if (shown.isEmpty()) item(key = "none") {
                        EmptyState(Icons.Outlined.SearchOff, "Nothing found", if (ui.query.isNotBlank()) "No bookmark here matches “${ui.query.trim()}”." else "There is nothing in this collection.")
                    }
                    items(shown, key = { it.id }) { rec ->
                        BookmarkRow(rec, a, onOpen = { open(rec) }, onMore = { showing = rec.id }, onDelete = { a.onDelete(rec) }, modifier = Modifier.animateItem(),
                            onStar = { a.onUpdate(rec.id, JsonObject(mapOf("favorite" to JsonPrimitive(!rec.fields.bool("favorite"))))) })
                    }
                }
            }
        }
    }

    ui.all.firstOrNull { it.id == showing }?.let { rec ->
        BookmarkSheet(rec, cols, a, onOpen = { showing = null; open(it) }, onDelete = { showing = null; a.onDelete(rec) }, onDismiss = { showing = null })
    }
    if (adding) Sheet({ adding = false }, "Save a link") {
        LaunchedEffect(Unit) { if (link.isBlank()) link = clipboardLink(ctx).orEmpty() }
        AddBookmarkBody(link, { link = it }, title, { title = it }, cols, filter?.takeIf { it != STARRED }, a) { adding = false; link = ""; title = "" }
    }
}

@Composable
private fun BookmarkRow(rec: Rec, a: BookmarkActions, onOpen: () -> Unit, onMore: () -> Unit, onStar: () -> Unit, onDelete: () -> Unit, modifier: Modifier) {
    val f = rec.fields
    val c = MaterialTheme.colorScheme
    val name = f.str("title") ?: f.str("url") ?: "Untitled"
    Swipeable(right = null, left = SwipeAct("Delete", Icons.Outlined.DeleteOutline, c.errorContainer, c.onErrorContainer, run = onDelete), modifier = modifier) {
        ListRow(name, onClick = onOpen, onHold = onMore, lead = { SiteIcon(rec, a, 32) },
            line = listOfNotNull(if (f.str("kind") == "image") "Picture" else f.str("siteName") ?: host(f.str("url")), f.collection()).joinToString(" · "), marks = { if (!rec.synced) NotSynced() },
            end = {
                Row(Modifier.offset(x = 12.dp)) {
                    StarButton(f.bool("favorite"), name, onStar)
                    IconButton(onMore, Modifier.size(44.dp)) { Icon(Icons.Outlined.MoreVert, "More about $name", Modifier.size(20.dp), tint = c.outline) }
                }
            })
    }
}

@Composable
private fun StarButton(on: Boolean, name: String, onClick: () -> Unit) = IconButton(onClick, Modifier.size(44.dp)) {
    Icon(if (on) Icons.Rounded.Star else Icons.Rounded.StarOutline, if (on) "Remove the star from $name" else "Star $name", Modifier.size(21.dp), tint = if (on) MaterialTheme.tones.star else MaterialTheme.colorScheme.outline)
}

/** A bookmark gets its picture once, when it is made. */
private fun Rec.pictureKey() = serverId?.let { "bookmark $it" }

/** The site's icon (or a picture bookmark's preview), else its letters on its own colour. */
@Composable
private fun SiteIcon(rec: Rec, a: BookmarkActions, sizeDp: Int) {
    val f = rec.fields
    val url = f.str("url")
    val picture = f.str("kind") == "image" && f.bool("hasThumb")
    val b = smallPicture(if (picture) rec.pictureKey() else if (isWebLink(url)) "icon ${host(url)}" else null) { if (picture) a.thumb(rec) else a.icon(url!!) }
    val shape = RoundedCornerShape((sizeDp * 0.3f).dp)
    if (b == null) Tile(host(url) ?: f.str("title") ?: "?", size = sizeDp.dp)
    else if (picture) Image(b, null, Modifier.size(sizeDp.dp).clip(shape), contentScale = ContentScale.Crop)
    // Icons are drawn for a light page: they stand on white, also in the dark
    else Box(Modifier.size(sizeDp.dp).clip(shape).background(Color.White).border(1.dp, MaterialTheme.colorScheme.outlineVariant, shape).padding((sizeDp * 0.18f).dp)) { Image(b, null, Modifier.fillMaxSize(), contentScale = ContentScale.Fit) }
}

/** One bookmark, open for changes; they are saved when the sheet closes, however it closes. */
@Composable
private fun BookmarkSheet(rec: Rec, cols: List<String>, a: BookmarkActions, onOpen: (Rec) -> Unit, onDelete: () -> Unit, onDismiss: () -> Unit) {
    var form by rememberSaveable(rec.id) { mutableStateOf(bookmarkForm(rec.fields)) }
    val save = {
        val changes = bookmarkChanges(rec.fields, form)
        if (changes.isNotEmpty()) a.onUpdate(rec.id, changes)
    }
    Sheet({ save(); onDismiss() }) { BookmarkBody(rec, form, { form = it }, cols, a, onOpen = { save(); onOpen(rec.copy(fields = JsonObject(rec.fields + bookmarkChanges(rec.fields, form)))) }, onDelete) }
}

/** What can be changed about a bookmark, as words. */
internal fun bookmarkForm(f: JsonObject): Map<String, String> = mapOf("title" to f.str("title").orEmpty(), "url" to f.str("url").orEmpty(), "notes" to f.str("notes").orEmpty(),
    "tags" to tags(f).joinToString(", "), "category" to f.collection())

/** Only what differs. A title can't be emptied, a picture's link can't be changed, and no collection is "Unsorted". */
internal fun bookmarkChanges(f: JsonObject, form: Map<String, String>): JsonObject {
    fun v(k: String) = form[k].orEmpty().trim()
    return JsonObject(buildMap {
        if (v("title").isNotEmpty() && v("title") != f.str("title").orEmpty()) put("title", JsonPrimitive(v("title")))
        if (f.str("kind") == null && v("url") != f.str("url").orEmpty()) put("url", JsonPrimitive(v("url")))
        if (form["notes"].orEmpty() != f.str("notes").orEmpty()) put("notes", JsonPrimitive(form["notes"].orEmpty()))
        val t = v("tags").split(',').map { it.trim() }.filter { it.isNotEmpty() }
        if (t != tags(f)) put("tags", JsonArray(t.map(::JsonPrimitive)))
        val col = v("category").ifEmpty { UNSORTED }
        if (col != f.collection()) put("category", JsonPrimitive(col))
    })
}

@Composable
internal fun ColumnScope.BookmarkBody(rec: Rec, form: Map<String, String>, onChange: (Map<String, String>) -> Unit, cols: List<String>, a: BookmarkActions, onOpen: () -> Unit, onDelete: () -> Unit) {
    val f = rec.fields
    val ctx = LocalContext.current
    val c = MaterialTheme.colorScheme
    fun v(k: String) = form[k].orEmpty()
    fun set(k: String): (String) -> Unit = { onChange(form + (k to it)) }
    val picture = f.str("kind") == "image"
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(bottom = 10.dp)) {
        SiteIcon(rec, a, 38)
        Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
            Text(f.str("title") ?: "Bookmark", style = MaterialTheme.typography.headlineSmall, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.semantics { heading() })
            (if (picture) "Picture" else host(f.str("url")))?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant) }
        }
        if (isWebLink(f.str("url"))) IconButton({
            runCatching { ctx.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_SUBJECT, f.str("title")).putExtra(Intent.EXTRA_TEXT, f.str("url")), null)) }
        }, Modifier.size(44.dp)) { Icon(Icons.Outlined.Share, "Share", Modifier.size(20.dp), tint = c.onSurfaceVariant) }
        StarButton(f.bool("favorite"), f.str("title") ?: "this") { a.onUpdate(rec.id, JsonObject(mapOf("favorite" to JsonPrimitive(!f.bool("favorite"))))) }
    }
    if (picture) {
        val big = smallPicture(rec.pictureKey()) { a.thumb(rec) }
        big?.let { BigPicture(it, tallest = 260.dp) }
    }
    f.str("description")?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = c.onSurfaceVariant, maxLines = 4, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(bottom = 12.dp)) }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        WordField("Title", v("title"), set("title"), capital = KeyboardCapitalization.Sentences)
        if (f.str("kind") == null) WordField("Link", v("url"), set("url"), keyboard = KeyboardType.Uri)
        ChoiceField("Collection", v("category"), (cols + UNSORTED).distinct(), set("category"), free = true)
        WordField("Tags, with commas between", v("tags"), set("tags"))
        WordField("Notes", v("notes"), set("notes"), capital = KeyboardCapitalization.Sentences, lines = 3)
    }
    Text(if (rec.synced) "Changes are saved when you close this." else "Changes are saved when you close this. Not on the website yet.", style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant, modifier = Modifier.padding(top = 10.dp))
    Row(Modifier.padding(top = 14.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        LineButton(onDelete, danger = true) { Say("Delete", Icons.Outlined.DeleteOutline) }
        // A picture has nothing to open, unless it came with a link
        if (!picture || isWebLink(v("url"))) MainButton(onOpen, Modifier.weight(1f), enabled = isWebLink(v("url").trim())) { Say("Open", Icons.AutoMirrored.Outlined.OpenInNew) }
    }
}

/** Paste a link (the clipboard's is filled in), and the title comes from the page. */
@Composable
internal fun ColumnScope.AddBookmarkBody(link: String, onLink: (String) -> Unit, title: String, onTitle: (String) -> Unit, cols: List<String>, collection: String?, a: BookmarkActions, onDone: () -> Unit) {
    var col by rememberSaveable { mutableStateOf(collection ?: UNSORTED) }
    var star by rememberSaveable { mutableStateOf(false) }
    var own by rememberSaveable { mutableStateOf(title.isNotBlank()) } // a title you typed yourself stays
    var preview by remember { mutableStateOf<JsonObject?>(null) }
    var looking by remember { mutableStateOf(false) }
    val url = normalise(link)
    LaunchedEffect(url) {
        preview = null
        if (url == null) return@LaunchedEffect
        delay(500)
        looking = true
        val read = a.preview(url)
        looking = false
        preview = read
        read?.str("title")?.let { if (!own) onTitle(it) }
    }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        WordField("Link", link, onLink, keyboard = KeyboardType.Uri)
        WordField("Title", title, { own = it.isNotBlank(); onTitle(it) }, capital = KeyboardCapitalization.Sentences, hint = if (looking) "Reading it from the page…" else host(url))
        ChoiceField("Collection", col, (cols + UNSORTED).distinct(), { col = it }, free = true)
        preview?.str("description")?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 3, overflow = TextOverflow.Ellipsis) }
        Tick("Star it", star, { star = it })
        MainButton({ if (url != null) { a.onCreate(newBookmark(url, title, col, star, preview)); onDone() } }, Modifier.fillMaxWidth(), enabled = url != null) { Say("Save") }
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
