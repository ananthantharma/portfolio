package org.ananthan.notes.ui.records

import android.content.Intent
import android.graphics.BitmapFactory
import android.net.Uri
import android.util.Base64
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.Cake
import androidx.compose.material.icons.outlined.Call
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.MailOutline
import androidx.compose.material.icons.outlined.PeopleOutline
import androidx.compose.material.icons.outlined.PersonAddAlt
import androidx.compose.material.icons.outlined.SearchOff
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
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.ananthan.notes.api.ApiException
import org.ananthan.notes.invoices.fields
import org.ananthan.notes.records.CONTACT_DEPARTMENTS
import org.ananthan.notes.records.CONTACT_POSITIONS
import org.ananthan.notes.records.Rec
import org.ananthan.notes.records.str
import org.ananthan.notes.ui.common.AddButton
import org.ananthan.notes.ui.common.Chip
import org.ananthan.notes.ui.common.ChipLine
import org.ananthan.notes.ui.common.ChoiceField
import org.ananthan.notes.ui.common.EmptyState
import org.ananthan.notes.ui.common.Fact
import org.ananthan.notes.ui.common.Frame
import org.ananthan.notes.ui.common.FrameTop
import org.ananthan.notes.ui.common.Line
import org.ananthan.notes.ui.common.LineButton
import org.ananthan.notes.ui.common.ListRow
import org.ananthan.notes.ui.common.MainButton
import org.ananthan.notes.ui.common.NotSynced
import org.ananthan.notes.ui.common.Say
import org.ananthan.notes.ui.common.SearchField
import org.ananthan.notes.ui.common.Segments
import org.ananthan.notes.ui.common.Sheet
import org.ananthan.notes.ui.common.SoftButton
import org.ananthan.notes.ui.common.SwipeAct
import org.ananthan.notes.ui.common.Swipeable
import org.ananthan.notes.ui.common.Tile
import org.ananthan.notes.ui.common.TopTool
import org.ananthan.notes.ui.common.WordField
import org.ananthan.notes.ui.tasks.CapturedImage
import org.ananthan.notes.ui.tasks.rememberPasted

data class ContactActions(
    val onSearch: (String) -> Unit = {},
    val onCreate: (JsonObject) -> Unit = {},
    val onUpdate: (String, JsonObject) -> Unit = { _, _ -> },
    val onDelete: (Rec) -> Unit = {},
    val onUndo: () -> Unit = {},
    val onUndoShown: () -> Unit = {},
    val onNoticeShown: () -> Unit = {},
    val onRefresh: () -> Unit = {},
    val onGreetings: () -> Unit = {},
    /** Gemini reads a contact from pasted text and/or a picture; throws when it finds none. */
    val onRead: suspend (String?, CapturedImage?) -> JsonObject = { _, _ -> throw ApiException(422, "Couldn’t find contact details in that.") },
)

/** How the list sorts and what search looks through. */
fun contactSort(f: JsonObject) = f.str("name").orEmpty()
fun contactSearch(f: JsonObject) = listOf("name", "company", "position", "department", "email", "phone", "notes").mapNotNull { f.str(it) }.joinToString(" ")

private val CONTACT_KEYS = listOf("name", "company", "phone", "email", "position", "department", "type", "notes")
private val CONTACT_TYPES = listOf("Internal", "External")

/** What the form starts with: what a contact has, what Gemini read, or nothing yet. */
internal fun formOf(f: JsonObject?): Map<String, String> = CONTACT_KEYS.associateWith { k -> f?.str(k) ?: if (k == "type") "External" else "" }

/** What to save: everything filled in for someone new ([was] null), else only what differs. An emptied field is null, so the website removes it. */
internal fun changesIn(was: JsonObject?, now: Map<String, String>): JsonObject {
    val before = was?.let(::formOf).orEmpty()
    return JsonObject(CONTACT_KEYS.mapNotNull { k ->
        val v = now[k].orEmpty().trim()
        if (v == before[k].orEmpty().trim()) null else k to if (v.isEmpty()) JsonNull else JsonPrimitive(v)
    }.toMap())
}

/** Enough to save: the website needs a name and a company. */
private fun Map<String, String>.isComplete() = !get("name").isNullOrBlank() && !get("company").isNullOrBlank()

private fun JsonObject.isInternal() = (str("type") ?: "External") == "Internal"

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ContactsScreen(ui: RecordsUi, a: ContactActions, startWith: String? = null, startReading: Boolean = false) {
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    var type by rememberSaveable { mutableStateOf<String?>(null) }
    var showing by rememberSaveable { mutableStateOf(startWith) }
    var editing by rememberSaveable { mutableStateOf<String?>(null) } // id, or "" for a new contact
    var reading by rememberSaveable { mutableStateOf(startReading) }
    // Someone new you started on waits here when the sheet is swiped away
    var draft by rememberSaveable { mutableStateOf(formOf(null)) }
    var checking by rememberSaveable { mutableStateOf(false) }
    val pasted = rememberPasted()
    var refreshing by remember { mutableStateOf(false) }

    LaunchedEffect(ui.undo) {
        if (ui.undo == null) return@LaunchedEffect
        val r = snackbar.showSnackbar("Contact deleted", actionLabel = "Undo", duration = SnackbarDuration.Short)
        if (r == SnackbarResult.ActionPerformed) a.onUndo() else a.onUndoShown()
    }
    LaunchedEffect(ui.notice) { ui.notice?.let { snackbar.showSnackbar(it); a.onNoticeShown() } }

    val shown = ui.shown.filter { type == null || it.fields.isInternal() == (type == "Internal") }
    val known = ui.all.size
    Frame(
        top = {
            FrameTop("Contacts", line = AnnotatedString(if (known == 0) "The people you work with" else if (known == 1) "1 person" else "$known people")) {
                TopTool(Icons.Outlined.Cake, "Greetings", a.onGreetings)
                TopTool(Icons.Outlined.AutoAwesome, "Add with Gemini", { reading = true })
            }
        },
        floating = { AddButton(Icons.Outlined.PersonAddAlt, "New contact", { editing = "" }) },
        snackbar = snackbar,
    ) { bottom ->
        Column(Modifier.fillMaxSize()) {
            if (known > 0) {
                SearchField(ui.query, a.onSearch, "Search name, company, role", Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp))
                ChipLine(Modifier.padding(vertical = 8.dp)) {
                    Chip(type == null, { type = null }, "All")
                    CONTACT_TYPES.forEach { t -> Chip(type == t, { type = if (type == t) null else t }, t, count = ui.all.count { it.fields.isInternal() == (t == "Internal") }) }
                }
            }
            PullToRefreshBox(refreshing, onRefresh = { refreshing = true; a.onRefresh(); scope.launch { delay(900); refreshing = false } }, modifier = Modifier.weight(1f)) {
                LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(top = if (known > 0) 0.dp else 8.dp, bottom = bottom + 84.dp)) {
                    if (known == 0) item(key = "empty") { EmptyState(Icons.Outlined.PeopleOutline, "No contacts yet", "Add someone with the button below, or let Gemini read a signature or a business card. Contacts from the website show up here too.") }
                    else if (shown.isEmpty()) item(key = "none") {
                        EmptyState(Icons.Outlined.SearchOff, "Nobody found", if (ui.query.isNotBlank()) "No contact matches “${ui.query.trim()}”." else "Nobody is marked as ${type.orEmpty().lowercase()}.")
                    }
                    var last = ""
                    shown.forEach { rec ->
                        val letter = rec.fields.str("name")?.firstOrNull()?.uppercaseChar()?.takeIf { it.isLetter() }?.toString() ?: "#"
                        val mark = if (letter != last) letter else ""
                        last = letter
                        item(key = rec.id) { ContactRow(rec, mark, onOpen = { showing = rec.id }, onDelete = { a.onDelete(rec) }, Modifier.animateItem()) }
                    }
                }
            }
        }
    }

    ui.all.firstOrNull { it.id == showing }?.let { rec ->
        Sheet({ showing = null }) { ContactBody(rec, onEdit = { showing = null; editing = rec.id }, onDelete = { showing = null; a.onDelete(rec) }) }
    }
    when (val id = editing) {
        null -> {}
        "" -> {
            val done = { draft = formOf(null); checking = false; editing = null }
            Sheet({ editing = null }, if (checking) "Check and save" else "New contact", if (checking) "This is what Gemini read. Correct what it got wrong." else null,
                tools = { if (draft != formOf(null)) TextButton({ draft = formOf(null); checking = false }) { Text("Clear") } }) {
                ContactFormBody(draft, { draft = it }, "Add contact") { a.onCreate(changesIn(null, draft)); done() }
            }
        }
        else -> ui.all.firstOrNull { it.id == id }?.let { rec ->
            var form by rememberSaveable(id) { mutableStateOf(formOf(rec.fields)) }
            val close = {
                val changes = changesIn(rec.fields, form)
                if (form.isComplete() && changes.isNotEmpty()) a.onUpdate(rec.id, changes)
                editing = null
            }
            Sheet(close, "Edit contact") { ContactFormBody(form, { form = it }, "Save", close) }
        }
    }
    if (reading) ContactCaptureSheet(pasted, a.onRead, onFound = { found -> reading = false; pasted.clear(); draft = formOf(found); checking = true; editing = "" }, onDismiss = { reading = false })
}

/** One person. [letter] stands in front of the first of its letter. */
@Composable
private fun ContactRow(rec: Rec, letter: String, onOpen: () -> Unit, onDelete: () -> Unit, modifier: Modifier) {
    val f = rec.fields
    val c = MaterialTheme.colorScheme
    val ctx = LocalContext.current
    val name = f.str("name") ?: "No name"
    Swipeable(right = null, left = SwipeAct("Delete", Icons.Outlined.DeleteOutline, c.errorContainer, c.onErrorContainer, run = onDelete), modifier = modifier) {
        ListRow(name, onClick = onOpen, line = listOfNotNull(f.str("company"), f.str("position")).joinToString(" · ").ifEmpty { null }, marks = { if (!rec.synced) NotSynced() },
            lead = {
                Text(letter, style = MaterialTheme.typography.titleSmall, color = c.primary, modifier = Modifier.width(22.dp))
                Avatar(f, 38)
            },
            end = {
                f.str("phone")?.let { phone ->
                    IconButton({ runCatching { ctx.startActivity(dial(phone)) } }, Modifier.offset(x = 10.dp).size(44.dp)) { Icon(Icons.Outlined.Call, "Call $name", Modifier.size(20.dp), tint = c.primary) }
                }
            })
    }
}

private fun dial(phone: String) = Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + Uri.encode(phone)))

/** The contact's photo (a small JPEG kept on the website), or their initials on a colour from their name. */
@Composable
fun Avatar(f: JsonObject, sizeDp: Int) {
    val photo = f.str("photo") ?: f.str("image")?.takeIf { it.startsWith("data:image") }
    val bitmap: ImageBitmap? = remember(photo) { photo?.let(::decodeDataUrl) }
    if (bitmap != null) Image(bitmap, null, Modifier.size(sizeDp.dp).clip(CircleShape), contentScale = ContentScale.Crop)
    else Tile(f.str("name").orEmpty(), size = sizeDp.dp, round = true)
}

internal fun decodeDataUrl(url: String): ImageBitmap? = runCatching {
    val bytes = Base64.decode(url.substringAfter("base64,", ""), Base64.DEFAULT)
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
}.getOrNull()

/** Who it is, the ways to reach them, and everything else known. */
@Composable
internal fun ColumnScope.ContactBody(rec: Rec, onEdit: () -> Unit, onDelete: () -> Unit) {
    val f = rec.fields
    val ctx = LocalContext.current
    val c = MaterialTheme.colorScheme
    val go = { intent: Intent -> runCatching { ctx.startActivity(intent) }; Unit }
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 4.dp)) {
        Avatar(f, 56)
        Column(Modifier.weight(1f).padding(start = 14.dp)) {
            Text(f.str("name") ?: "No name", style = MaterialTheme.typography.headlineMedium, modifier = Modifier.semantics { heading() })
            listOfNotNull(f.str("position"), f.str("company")).joinToString(" · ").ifEmpty { null }?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = c.onSurfaceVariant) }
        }
    }
    val phone = f.str("phone")
    val email = f.str("email")
    if (phone != null || email != null) Row(Modifier.padding(top = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        val tight = PaddingValues(horizontal = 8.dp, vertical = 8.dp)
        if (phone != null) {
            SoftButton({ go(dial(phone)) }, Modifier.weight(1f), padding = tight) { Say("Call", Icons.Outlined.Call) }
            SoftButton({ go(Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:" + Uri.encode(phone)))) }, Modifier.weight(1f), padding = tight) { Say("Text", Icons.Outlined.ChatBubbleOutline) }
        }
        if (email != null) SoftButton({ go(Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:" + Uri.encode(email)))) }, Modifier.weight(1f), padding = tight) { Say("Email", Icons.Outlined.MailOutline) }
    }
    Column(Modifier.padding(top = 12.dp)) {
        val facts = listOf("Phone" to phone, "Email" to email, "Company" to f.str("company"), "Role" to f.str("position"),
            "Department" to f.str("department"), "Type" to (f.str("type") ?: "External"), "Notes" to f.str("notes")).filter { it.second != null }
        facts.forEachIndexed { i, (label, value) -> if (i > 0) Line(); Fact(label, value!!) }
    }
    if (!rec.synced) Text("Not on the website yet. It goes up at the next sync.", style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant, modifier = Modifier.padding(top = 8.dp))
    Row(Modifier.padding(top = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        LineButton(onDelete, danger = true) { Say("Delete", Icons.Outlined.DeleteOutline) }
        MainButton(onEdit, Modifier.weight(1f)) { Say("Edit", Icons.Outlined.Edit) }
    }
}

/** The fields of a contact, for someone new and for a change. */
@Composable
internal fun ColumnScope.ContactFormBody(form: Map<String, String>, onChange: (Map<String, String>) -> Unit, save: String, onSave: () -> Unit) {
    var tried by rememberSaveable { mutableStateOf(false) }
    fun v(k: String) = form[k].orEmpty()
    fun set(k: String): (String) -> Unit = { onChange(form + (k to it)) }
    fun needed(k: String) = if (tried && v(k).isBlank()) "Needed" else null
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        WordField("Name", v("name"), set("name"), capital = KeyboardCapitalization.Words, wrong = needed("name"))
        WordField("Company", v("company"), set("company"), capital = KeyboardCapitalization.Words, wrong = needed("company"))
        WordField("Phone", v("phone"), set("phone"), keyboard = KeyboardType.Phone)
        WordField("Email", v("email"), set("email"), keyboard = KeyboardType.Email)
        ChoiceField("Role", v("position"), CONTACT_POSITIONS, set("position"), none = "None")
        ChoiceField("Department", v("department"), CONTACT_DEPARTMENTS, set("department"), none = "None")
        Segments(CONTACT_TYPES, v("type"), set("type"), Modifier.fillMaxWidth()) { it }
        WordField("Notes", v("notes"), set("notes"), capital = KeyboardCapitalization.Sentences, lines = 3)
        MainButton({ tried = true; if (form.isComplete()) onSave() }, Modifier.fillMaxWidth().padding(top = 6.dp)) { Say(save) }
    }
}
