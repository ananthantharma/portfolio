package org.ananthan.notes.ui.records

import android.content.Intent
import android.graphics.BitmapFactory
import android.net.Uri
import android.util.Base64
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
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
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Cake
import androidx.compose.material.icons.outlined.Call
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.MailOutline
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenu
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material3.SmallFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.rememberModalBottomSheetState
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.ananthan.notes.records.CONTACT_DEPARTMENTS
import org.ananthan.notes.records.CONTACT_POSITIONS
import org.ananthan.notes.records.Rec
import org.ananthan.notes.records.str
import org.ananthan.notes.ui.common.accentFor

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
    val onRead: suspend (String?, org.ananthan.notes.ui.tasks.CapturedImage?) -> JsonObject = { _, _ -> throw org.ananthan.notes.api.ApiException(422, "Couldn’t find contact details in that.") },
)

/** How the list sorts and what search looks through. */
fun contactSort(f: JsonObject) = f.str("name").orEmpty()
fun contactSearch(f: JsonObject) = listOf("name", "company", "position", "department", "email", "phone", "notes").mapNotNull { f.str(it) }.joinToString(" ")

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ContactsScreen(ui: RecordsUi, a: ContactActions, startWith: String? = null, startReading: Boolean = false) {
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    var type by rememberSaveable { mutableStateOf<String?>(null) }
    var showing by rememberSaveable { mutableStateOf(startWith) }
    var editing by rememberSaveable { mutableStateOf<String?>(null) } // id, or "" for a new contact
    var refreshing by remember { mutableStateOf(false) }
    var reading by rememberSaveable { mutableStateOf(startReading) }
    var prefill by remember { mutableStateOf<JsonObject?>(null) }

    LaunchedEffect(ui.undo) {
        if (ui.undo == null) return@LaunchedEffect
        val r = snackbar.showSnackbar("Contact deleted", actionLabel = "Undo", duration = SnackbarDuration.Short)
        if (r == SnackbarResult.ActionPerformed) a.onUndo() else a.onUndoShown()
    }
    LaunchedEffect(ui.notice) { ui.notice?.let { snackbar.showSnackbar(it); a.onNoticeShown() } }

    val list = ui.shown.filter { type == null || (it.fields.str("type") ?: "External") == type }
    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = { SnackbarHost(snackbar) },
        floatingActionButton = {
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                SmallFloatingActionButton(onClick = { reading = true }, containerColor = MaterialTheme.colorScheme.secondaryContainer,
                    contentColor = MaterialTheme.colorScheme.onSecondaryContainer, shape = CircleShape) { Icon(Icons.Outlined.AutoAwesome, "Add with Gemini") }
                FloatingActionButton(onClick = { prefill = null; editing = "" }, containerColor = MaterialTheme.colorScheme.primary,
                    contentColor = MaterialTheme.colorScheme.onPrimary, shape = CircleShape) { Icon(Icons.Outlined.Add, "New contact") }
            }
        },
    ) { pad ->
        PullToRefreshBox(refreshing, onRefresh = { refreshing = true; a.onRefresh(); scope.launch { kotlinx.coroutines.delay(900); refreshing = false } },
            modifier = Modifier.padding(pad).fillMaxSize()) {
            LazyColumn(contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 110.dp), modifier = Modifier.fillMaxSize()) {
                item(key = "header") {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.weight(1f)) {
                            ListHeader("PEOPLE YOU WORK WITH", "Contacts",
                                if (ui.all.isEmpty()) "No contacts yet" else "${ui.all.size} on the phone and the website · swipe left to delete")
                        }
                        IconButton(onClick = a.onGreetings, modifier = Modifier.statusBarsPadding()) { Icon(Icons.Outlined.Cake, "Greetings", tint = MaterialTheme.colorScheme.primary) }
                    }
                    SearchField(ui.query, "Search name, company, role…", a.onSearch)
                    Row(Modifier.horizontalScroll(rememberScrollState()).padding(vertical = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf(null to "All", "Internal" to "Internal", "External" to "External").forEach { (v, label) ->
                            FilterChip(type == v, onClick = { type = v }, label = { Text(label) })
                        }
                    }
                }
                if (list.isEmpty()) item(key = "empty") {
                    Text(if (ui.query.isNotBlank() || type != null) "No contacts match." else "Tap + to add someone. Contacts you add on the website show up here too.",
                        style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 40.dp, start = 8.dp))
                }
                var last = ""
                list.forEach { rec ->
                    val letter = (rec.fields.str("name")?.firstOrNull()?.uppercaseChar() ?: '#').let { if (it.isLetter()) it.toString() else "#" }
                    if (letter != last) {
                        last = letter
                        item(key = "h-$letter") { Text(letter, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary,
                            fontWeight = FontWeight.Bold, modifier = Modifier.padding(start = 6.dp, top = 12.dp, bottom = 4.dp)) }
                    }
                    item(key = rec.id) {
                        SwipeToDelete(onDelete = { a.onDelete(rec) }, modifier = Modifier.animateItem().padding(vertical = 3.dp)) {
                            ContactRow(rec, onOpen = { showing = rec.id })
                        }
                    }
                }
            }
        }
    }

    ui.all.firstOrNull { it.id == showing }?.let { rec ->
        ContactSheet(rec, onEdit = { showing = null; editing = rec.id }, onDelete = { showing = null; a.onDelete(rec) }, onDismiss = { showing = null })
    }
    editing?.let { id ->
        val rec = ui.all.firstOrNull { it.id == id }
        ContactForm(rec, prefill = if (rec == null) prefill else null, onDismiss = { editing = null; prefill = null }, onSave = { changes ->
            if (rec == null) a.onCreate(JsonObject(changes.filterValues { it !is JsonNull })) else if (changes.isNotEmpty()) a.onUpdate(rec.id, changes)
            editing = null; prefill = null
        })
    }
    if (reading) ContactCaptureSheet(a.onRead, onFound = { found -> reading = false; prefill = found; editing = "" }, onDismiss = { reading = false })
}

@Composable
private fun ContactRow(rec: Rec, onOpen: () -> Unit) {
    val f = rec.fields
    val ctx = LocalContext.current
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(MaterialTheme.colorScheme.surfaceContainerLowest)
        .clickable(onClick = onOpen).padding(horizontal = 10.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Avatar(f, 40)
        Column(Modifier.weight(1f).padding(start = 12.dp)) {
            Text(f.str("name") ?: "No name", style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(listOfNotNull(f.str("position"), f.str("company")).joinToString(" · ").ifEmpty { "—" } + if (!rec.synced) " · not synced yet" else "",
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        f.str("phone")?.let { phone ->
            IconButton(onClick = { ctx.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + Uri.encode(phone)))) }) {
                Icon(Icons.Outlined.Call, "Call", tint = MaterialTheme.colorScheme.primary)
            }
        }
    }
}

/** The contact's photo (a small JPEG kept on the website), or their initials on a colour from their name. */
@Composable
fun Avatar(f: JsonObject, sizeDp: Int) {
    val photo = f.str("photo") ?: f.str("image")?.takeIf { it.startsWith("data:image") }
    val bitmap: ImageBitmap? = remember(photo) { photo?.let(::decodeDataUrl) }
    val name = f.str("name").orEmpty()
    if (bitmap != null) {
        Image(bitmap, null, Modifier.size(sizeDp.dp).clip(CircleShape), contentScale = ContentScale.Crop)
    } else {
        Box(Modifier.size(sizeDp.dp).clip(CircleShape).background(accentFor(name)), contentAlignment = Alignment.Center) {
            Text(initials(name), style = MaterialTheme.typography.labelLarge.copy(fontSize = (sizeDp * 0.36).sp), fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onSurface)
        }
    }
}

fun initials(name: String): String = name.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }.let { w ->
    when { w.isEmpty() -> "?"; w.size == 1 -> w[0].take(2); else -> "${w.first().first()}${w.last().first()}" }
}.uppercase()

internal fun decodeDataUrl(url: String): ImageBitmap? = runCatching {
    val bytes = Base64.decode(url.substringAfter("base64,", ""), Base64.DEFAULT)
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
}.getOrNull()

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ContactSheet(rec: Rec, onEdit: () -> Unit, onDelete: () -> Unit, onDismiss: () -> Unit) {
    val f = rec.fields
    val ctx = LocalContext.current
    fun open(intent: Intent) = runCatching { ctx.startActivity(intent) }
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = MaterialTheme.colorScheme.background) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).navigationBarsPadding().padding(bottom = 16.dp),
            horizontalAlignment = Alignment.CenterHorizontally) {
            Avatar(f, 76)
            Text(f.str("name") ?: "No name", style = MaterialTheme.typography.headlineSmall, modifier = Modifier.padding(top = 10.dp))
            Text(listOfNotNull(f.str("position"), f.str("company")).joinToString(" · "), style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant)
            Row(Modifier.padding(vertical = 16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                val phone = f.str("phone"); val email = f.str("email")
                QuickAction(Icons.Outlined.Call, "Call", phone != null) { open(Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + Uri.encode(phone)))) }
                QuickAction(Icons.Outlined.ChatBubbleOutline, "Text", phone != null) { open(Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:" + Uri.encode(phone)))) }
                QuickAction(Icons.Outlined.MailOutline, "Email", email != null) { open(Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:" + Uri.encode(email)))) }
            }
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(MaterialTheme.colorScheme.surfaceContainerLowest).padding(vertical = 4.dp)) {
                listOf("Phone" to f.str("phone"), "Email" to f.str("email"), "Company" to f.str("company"), "Role" to f.str("position"),
                    "Department" to f.str("department"), "Type" to (f.str("type") ?: "External"), "Notes" to f.str("notes"))
                    .filter { it.second != null }.forEach { (label, value) -> Detail(label, value!!) }
            }
            Row(Modifier.fillMaxWidth().padding(top = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedButton(onClick = onDelete, modifier = Modifier.weight(1f)) { Icon(Icons.Outlined.DeleteOutline, null); Text("  Delete") }
                Button(onClick = onEdit, modifier = Modifier.weight(1f)) { Icon(Icons.Outlined.Edit, null); Text("  Edit") }
            }
            if (!rec.synced) Text("Not on the website yet — it goes up at the next sync.", style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 10.dp))
        }
    }
}

@Composable
private fun QuickAction(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, enabled: Boolean, onClick: () -> Unit) {
    val tint = if (enabled) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant
    Column(Modifier.width(76.dp).clip(RoundedCornerShape(14.dp)).background(MaterialTheme.colorScheme.surfaceContainerLowest)
        .clickable(enabled = enabled, onClick = onClick).padding(vertical = 10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Icon(icon, null, tint = tint)
        Text(label, style = MaterialTheme.typography.labelMedium, color = tint, modifier = Modifier.padding(top = 4.dp))
    }
}

@Composable
internal fun Detail(label: String, value: String) {
    Column(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 8.dp)) {
        Text(label.uppercase(), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(top = 2.dp))
    }
}

/** New contact ([rec] null) or edit. Saves only what changed; an emptied field is sent as null so the website removes it. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ContactForm(rec: Rec?, prefill: JsonObject? = null, onDismiss: () -> Unit, onSave: (JsonObject) -> Unit) {
    val f = rec?.fields ?: JsonObject(emptyMap())
    val keys = listOf("name", "company", "phone", "email", "position", "department", "type", "notes")
    // A new contact can start from what Gemini read; it's still checked here before saving
    val start = prefill ?: f
    val values = remember { keys.associateWith { k -> mutableStateOf(start.str(k) ?: if (k == "type") "External" else "") } }
    var tried by remember { mutableStateOf(false) }
    fun v(k: String) = values.getValue(k).value
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = MaterialTheme.colorScheme.background) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).imePadding().navigationBarsPadding().padding(bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(if (rec != null) "Edit contact" else if (prefill != null) "Check and save" else "New contact", style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
                IconButton(onClick = onDismiss) { Icon(Icons.Outlined.Close, "Close") }
            }
            Field("Name *", values.getValue("name"), error = tried && v("name").isBlank())
            Field("Company *", values.getValue("company"), error = tried && v("company").isBlank())
            Field("Phone", values.getValue("phone"), KeyboardType.Phone)
            Field("Email", values.getValue("email"), KeyboardType.Email)
            Choice("Role", CONTACT_POSITIONS, values.getValue("position"))
            Choice("Department", CONTACT_DEPARTMENTS, values.getValue("department"))
            SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                listOf("Internal", "External").forEachIndexed { i, t ->
                    SegmentedButton(v("type") == t, onClick = { values.getValue("type").value = t }, shape = SegmentedButtonDefaults.itemShape(i, 2)) { Text(t) }
                }
            }
            Field("Notes", values.getValue("notes"), single = false)
            Button(onClick = {
                tried = true
                if (v("name").isBlank() || v("company").isBlank()) return@Button
                val changes = keys.mapNotNull { k ->
                    val now = v(k).trim(); val before = f.str(k) ?: if (k == "type" && rec != null) "External" else ""
                    if (now == before) null else k to (if (now.isEmpty()) JsonNull else JsonPrimitive(now) as JsonElement)
                }.toMap()
                onSave(JsonObject(changes))
            }, modifier = Modifier.fillMaxWidth().height(48.dp)) { Text(if (rec == null) "Add contact" else "Save") }
        }
    }
}

@Composable
internal fun Field(label: String, state: androidx.compose.runtime.MutableState<String>, keyboard: KeyboardType = KeyboardType.Text,
                   single: Boolean = true, error: Boolean = false) {
    OutlinedTextField(state.value, { state.value = it }, label = { Text(label) }, singleLine = single, minLines = if (single) 1 else 3,
        isError = error, supportingText = if (error) ({ Text("Needed") }) else null,
        keyboardOptions = KeyboardOptions(keyboardType = keyboard), modifier = Modifier.fillMaxWidth())
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Choice(label: String, options: List<String>, state: androidx.compose.runtime.MutableState<String>) {
    var open by remember { mutableStateOf(false) }
    ExposedDropdownMenuBox(open, { open = it }) {
        OutlinedTextField(state.value.ifEmpty { "—" }, {}, readOnly = true, label = { Text(label) },
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(open) },
            modifier = Modifier.fillMaxWidth().menuAnchor(androidx.compose.material3.ExposedDropdownMenuAnchorType.PrimaryNotEditable))
        ExposedDropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            DropdownMenuItem(text = { Text("None") }, onClick = { state.value = ""; open = false })
            options.forEach { o -> DropdownMenuItem(text = { Text(o) }, onClick = { state.value = o; open = false }) }
        }
    }
}

@Composable
internal fun ListHeader(kicker: String, title: String, line: String) {
    Column(Modifier.statusBarsPadding().padding(top = 12.dp, bottom = 8.dp)) {
        Text(kicker, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
        Text(title, style = MaterialTheme.typography.headlineSmall)
        Text(line, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
internal fun SearchField(query: String, hint: String, onChange: (String) -> Unit) {
    OutlinedTextField(query, onChange, placeholder = { Text(hint) }, singleLine = true,
        leadingIcon = { Icon(Icons.Outlined.Search, null) },
        trailingIcon = { if (query.isNotEmpty()) IconButton(onClick = { onChange("") }) { Icon(Icons.Outlined.Close, "Clear") } },
        shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth())
}

/** A row that deletes when swiped left (the list offers Undo). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun SwipeToDelete(onDelete: () -> Unit, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    val state = androidx.compose.material3.rememberSwipeToDismissBoxState(confirmValueChange = { v ->
        if (v == androidx.compose.material3.SwipeToDismissBoxValue.EndToStart) { onDelete(); true } else false
    }, positionalThreshold = { it * 0.35f })
    androidx.compose.material3.SwipeToDismissBox(state, modifier = modifier, enableDismissFromStartToEnd = false, backgroundContent = {
        Row(Modifier.fillMaxSize().clip(RoundedCornerShape(14.dp)).background(MaterialTheme.colorScheme.errorContainer).padding(horizontal = 20.dp),
            horizontalArrangement = Arrangement.End, verticalAlignment = Alignment.CenterVertically) {
            Text("Delete  ", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onErrorContainer)
            Icon(Icons.Outlined.DeleteOutline, null, tint = MaterialTheme.colorScheme.onErrorContainer)
        }
    }) { content() }
}

