package org.ananthan.notes.ui.greetings

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Send
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Cake
import androidx.compose.material.icons.outlined.Celebration
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.FileUpload
import androidx.compose.material.icons.outlined.PeopleOutline
import androidx.compose.material.icons.outlined.PersonAddAlt
import androidx.compose.material.icons.outlined.PersonRemove
import androidx.compose.material.icons.outlined.SearchOff
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Switch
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.ananthan.notes.greetings.GreetingHoliday
import org.ananthan.notes.greetings.GreetingPerson
import org.ananthan.notes.greetings.GreetingsState
import org.ananthan.notes.greetings.SentGreeting
import org.ananthan.notes.greetings.comingUp
import org.ananthan.notes.greetings.gets
import org.ananthan.notes.greetings.next
import org.ananthan.notes.greetings.nextBirthday
import org.ananthan.notes.ui.common.AddButton
import org.ananthan.notes.ui.common.AskFirst
import org.ananthan.notes.ui.common.Chip
import org.ananthan.notes.ui.common.EmptyState
import org.ananthan.notes.ui.common.Frame
import org.ananthan.notes.ui.common.FrameTop
import org.ananthan.notes.ui.common.Line
import org.ananthan.notes.ui.common.LineButton
import org.ananthan.notes.ui.common.ListRow
import org.ananthan.notes.ui.common.RowBones
import org.ananthan.notes.ui.common.Say
import org.ananthan.notes.ui.common.SearchField
import org.ananthan.notes.ui.common.SectionLabel
import org.ananthan.notes.ui.common.Segments
import org.ananthan.notes.ui.common.StatusStrip
import org.ananthan.notes.ui.common.SwipeAct
import org.ananthan.notes.ui.common.Swipeable
import org.ananthan.notes.ui.common.Tile
import org.ananthan.notes.ui.common.dayText
import org.ananthan.notes.ui.common.rememberDrafts
import org.ananthan.notes.ui.theme.tones

class GreetingsActions(
    val onBack: () -> Unit = {},
    val onRefresh: () -> Unit = {},
    val onPause: (Boolean) -> Unit = {},
    val onSavePerson: (GreetingPerson, done: (String?) -> Unit) -> Unit = { _, _ -> },
    val onRemove: (GreetingPerson, Boolean) -> Unit = { _, _ -> },
    val onTick: (GreetingPerson, GreetingHoliday, Boolean) -> Unit = { _, _, _ -> },
    val onTickAll: (GreetingHoliday, Boolean) -> Unit = { _, _ -> },
    val onSaveHoliday: (GreetingHoliday, everyone: Boolean, done: (String?) -> Unit) -> Unit = { _, _, _ -> },
    val onDeleteHoliday: (GreetingHoliday) -> Unit = {},
    val onImport: (String) -> Unit = {},
    val onMessageShown: () -> Unit = {},
)

enum class GreetingsTab(val label: String) { People("People"), Holidays("Holidays"), Sent("Sent") }

private fun day(d: LocalDate, pattern: String) = d.format(DateTimeFormatter.ofPattern(pattern, Locale.getDefault()))

/** Greetings: who gets birthday and holiday messages, which holidays, and what was sent. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun GreetingsScreen(ui: GreetingsUi, a: GreetingsActions, start: GreetingsTab = GreetingsTab.People) {
    val snackbar = remember { SnackbarHostState() }
    var tab by rememberSaveable { mutableStateOf(start) }
    var query by rememberSaveable { mutableStateOf("") }
    var showRemoved by rememberSaveable { mutableStateOf(false) }
    var person by rememberSaveable { mutableStateOf<String?>(null) } // id, or "" for someone new
    var holiday by rememberSaveable { mutableStateOf<String?>(null) }
    var deleting by remember { mutableStateOf<GreetingHoliday?>(null) }
    val people = rememberDrafts<GreetingPerson>()
    val holidays = rememberDrafts<GreetingHoliday>()
    LaunchedEffect(ui.message) { ui.message?.let { snackbar.showSnackbar(it); a.onMessageShown() } }
    val s = ui.state
    val c = MaterialTheme.colorScheme

    Frame(
        top = {
            FrameTop("Greetings", onBack = a.onBack, line = s?.let { buildAnnotatedString { if (it.paused) withStyle(SpanStyle(color = c.error)) { append("Paused: nothing is sent") } else append("Sending is on") } }) {
                if (s != null) Switch(!s.paused, onCheckedChange = { a.onPause(!it) }, modifier = Modifier.padding(end = 10.dp).semantics { contentDescription = "Send messages" })
            }
        },
        floating = {
            if (s != null && tab == GreetingsTab.People) AddButton(Icons.Outlined.PersonAddAlt, "Add a person", { person = "" })
            if (s != null && tab == GreetingsTab.Holidays) AddButton(Icons.Outlined.Add, "Add a holiday", { holiday = "" })
        },
        snackbar = snackbar,
    ) { bottom ->
        Column(Modifier.fillMaxSize()) {
            if (ui.error != null) StatusStrip(Icons.Outlined.ErrorOutline, ui.error, Modifier.padding(top = 6.dp), problem = true, action = if (ui.refreshing) null else "Try again", onAction = a.onRefresh)
            if (s == null) { if (ui.refreshing) RowBones(8); return@Column }
            val today = runCatching { LocalDate.parse(s.today) }.getOrDefault(LocalDate.now())
            Segments(GreetingsTab.entries, tab, { tab = it }, Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 4.dp)) { it.label }
            if (tab == GreetingsTab.People && s.people.isNotEmpty()) SearchField(query, { query = it }, "Search people", Modifier.padding(start = 16.dp, end = 16.dp, top = 8.dp))
            PullToRefreshBox(ui.refreshing, onRefresh = a.onRefresh, modifier = Modifier.weight(1f)) {
                LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(top = 4.dp, bottom = bottom + if (tab == GreetingsTab.Sent) 24.dp else 84.dp)) {
                    when (tab) {
                        GreetingsTab.People -> people(s, today, query.trim(), showRemoved, { showRemoved = it }, a) { person = it.id }
                        GreetingsTab.Holidays -> holidays(s, today, a, onEdit = { holiday = it.id }, onDelete = { deleting = it })
                        GreetingsTab.Sent -> {
                            if (s.sent.isEmpty()) item(key = "none-sent") { EmptyState(Icons.AutoMirrored.Outlined.Send, "Nothing sent yet", "Messages are listed here once they’re sent.") }
                            itemsIndexed(s.sent, key = { _, m -> "sent-" + m.id }) { i, m -> if (i > 0) Line(Modifier.padding(horizontal = 16.dp)); SentRow(m) }
                        }
                    }
                }
            }
        }
    }

    if (s != null) {
        person?.let { id -> (if (id.isEmpty()) GreetingPerson() else s.people.firstOrNull { it.id == id })?.let { p ->
            PersonSheet(p, people[id], { people[id] = it }, s, a.onSavePerson, onRemove = { person = null; people[id] = null; a.onRemove(p, true) }) { person = null }
        } }
        holiday?.let { id -> (if (id.isEmpty()) GreetingHoliday() else s.holidays.firstOrNull { it.id == id })?.let { h ->
            HolidaySheet(h, holidays[id], { holidays[id] = it }, a.onSaveHoliday, onDelete = { holiday = null; deleting = h }) { holiday = null }
        } }
    }
    deleting?.let { h -> AskFirst("Delete ${h.name}?", "It is also unticked for everyone. This can’t be undone.", "Delete", onYes = { deleting = null; holidays[h.id] = null; a.onDeleteHoliday(h) }, onNo = { deleting = null }) }
}

/** The next days on which something goes out, and to whom. */
private fun LazyListScope.soon(s: GreetingsState, today: LocalDate) {
    val soon = comingUp(s)
    if (soon.isEmpty()) return
    item(key = "soon") { SectionLabel("Coming up") }
    items(soon, key = { "soon-${it.date}" }) { u ->
        val c = MaterialTheme.colorScheme
        val days = ChronoUnit.DAYS.between(today, u.date)
        ListRow(u.names.take(2).joinToString(", ") + if (u.names.size > 2) " and ${u.names.size - 2} more" else "", height = 54.dp,
            line = "${when (days) { 0L -> "Today"; 1L -> "Tomorrow"; else -> "In $days days" }}, ${day(u.date, "EEE d MMM")} · ${u.messages} message${if (u.messages == 1) "" else "s"}",
            lead = { Box(Modifier.size(34.dp).clip(RoundedCornerShape(10.dp)).background(c.primaryContainer), contentAlignment = Alignment.Center) { Icon(Icons.Outlined.Cake, null, Modifier.size(19.dp), tint = c.onPrimaryContainer) } })
    }
}

private fun LazyListScope.people(s: GreetingsState, today: LocalDate, q: String, showRemoved: Boolean, onShowRemoved: (Boolean) -> Unit, a: GreetingsActions, onEdit: (GreetingPerson) -> Unit) {
    if (s.people.isEmpty()) { item(key = "import") { BringIn(a.onImport) }; return }
    val removed = s.people.count { it.removed }
    val shown = s.people.filter { it.removed == showRemoved && (q.isEmpty() || listOf(it.name, it.nickname, it.contact).any { x -> x.contains(q, ignoreCase = true) }) }
        .sortedBy { it.nextBirthday(today) ?: LocalDate.MAX }
    if (q.isEmpty() && !showRemoved) soon(s, today)
    item(key = "everyone") { SectionLabel(if (showRemoved) "Removed" else "Everyone", count = shown.size, action = if (showRemoved) "Back to everyone" else if (removed > 0) "Removed ($removed)" else null, onAction = { onShowRemoved(!showRemoved) }) }
    if (shown.isEmpty()) item(key = "nobody") {
        if (q.isNotEmpty()) EmptyState(Icons.Outlined.SearchOff, "Nobody found", "No one matches “$q”.") else EmptyState(Icons.Outlined.PeopleOutline, if (showRemoved) "Nobody removed" else "No people yet", if (showRemoved) "People you remove wait here, so you can add them back." else "Add someone with the button below.")
    }
    items(shown, key = { "person-" + it.id }) { p -> PersonRow(p, s.holidays, a, onEdit, Modifier.animateItem()) }
}

/** Who, when, and which holidays apply; tap a holiday to tick it. */
@Composable
private fun PersonRow(p: GreetingPerson, holidays: List<GreetingHoliday>, a: GreetingsActions, onEdit: (GreetingPerson) -> Unit, modifier: Modifier) {
    val c = MaterialTheme.colorScheme
    val birthday = if (p.month in 1..12 && p.day > 0) runCatching { day(LocalDate.of(2028, p.month, p.day), "d MMM") }.getOrNull() else null
    val unreachable = p.contact.isBlank()
    Swipeable(right = null, left = if (p.removed) null else SwipeAct("Remove", Icons.Outlined.PersonRemove, c.errorContainer, c.onErrorContainer, stays = true) { a.onRemove(p, true) }, modifier = modifier) {
        Column {
            ListRow(p.shownName + if (p.nickname.isNotBlank() && p.nickname != p.name) " (${p.name})" else "", height = 52.dp, onClick = if (p.removed) null else ({ onEdit(p) }),
                line = listOf(birthday ?: "No birthday set", if (unreachable) "no contact, so no messages" else (if (p.isChild) "parent: " else "contact: ") + p.contact).joinToString(" · "), lineColor = if (unreachable) c.error else c.onSurfaceVariant,
                lead = { Tile(p.shownName, size = 34.dp, round = true) },
                end = { if (p.removed) TextButton({ a.onRemove(p, false) }) { Text("Add back") } })
            if (p.note.isNotBlank()) Text(p.note, style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(start = 62.dp, end = 16.dp, bottom = 4.dp))
            if (!p.removed && !p.isChild && holidays.isNotEmpty()) Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(start = 62.dp, end = 16.dp, top = 2.dp, bottom = 10.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                holidays.forEach { h -> val on = h.id in p.holidays; Chip(on, { a.onTick(p, h, !on) }, h.name, Modifier.height(30.dp), icon = if (on) Icons.Rounded.Check else null) }
            }
        }
    }
}

private fun LazyListScope.holidays(s: GreetingsState, today: LocalDate, a: GreetingsActions, onEdit: (GreetingHoliday) -> Unit, onDelete: (GreetingHoliday) -> Unit) {
    val adults = s.people.filter { !it.removed && !it.isChild }
    if (s.holidays.isEmpty()) item(key = "no-holidays") { EmptyState(Icons.Outlined.Celebration, "No holidays yet", "Add one, then tick who it applies to.") }
    itemsIndexed(s.holidays, key = { _, h -> "holiday-" + h.id }) { i, h ->
        val c = MaterialTheme.colorScheme
        val next = h.next(today)
        val ticked = adults.count { it.gets(h) }
        Column(Modifier.animateItem()) {
            if (i > 0) Line(Modifier.padding(horizontal = 16.dp))
            ListRow(h.name, onClick = { onEdit(h) }, onHold = { onDelete(h) }, height = 54.dp, line = if (next != null) day(next, "d MMM yyyy") + (if (h.repeats) ", every year" else "") else "${dayText(h.date)} has passed. Set the next date.",
                lineColor = if (next != null) c.onSurfaceVariant else c.error, end = { IconButton({ onDelete(h) }, Modifier.offset(x = 10.dp).size(44.dp)) { Icon(Icons.Outlined.DeleteOutline, "Delete ${h.name}", Modifier.size(20.dp), tint = c.outline) } })
            if (h.sample.isNotBlank()) Text("“${h.sample}”", style = MaterialTheme.typography.bodyMedium, color = c.onSurfaceVariant, modifier = Modifier.padding(start = 16.dp, end = 16.dp, bottom = 8.dp))
            Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("Ticked for $ticked of ${adults.size}", style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                Chip(false, { a.onTickAll(h, true) }, "Tick everyone", enabled = ticked < adults.size)
                Chip(false, { a.onTickAll(h, false) }, "Clear all", enabled = ticked > 0)
            }
        }
    }
}

@Composable
private fun SentRow(m: SentGreeting) {
    val t = MaterialTheme.tones
    val c = MaterialTheme.colorScheme
    val (label, ink) = when (m.status) { "sent" -> "Sent" to t.up; "failed" -> "Not sent" to c.error; "already_wished" -> "Already wished" to t.info; else -> "Not confirmed" to t.due }
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 11.dp)) {
        Row {
            Text(m.contact, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f).padding(end = 12.dp))
            Text(listOf(m.occasion, dayText(m.date)).filter { it.isNotBlank() }.joinToString(" · "), style = MaterialTheme.typography.labelMedium, color = c.onSurfaceVariant, modifier = Modifier.align(Alignment.CenterVertically))
        }
        Text(m.text, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(top = 4.dp))
        Text(label + if (m.detail.isNotBlank()) ": ${m.detail}" else "", style = MaterialTheme.typography.labelMedium, color = ink, modifier = Modifier.padding(top = 5.dp))
    }
}

/** With nobody on the list yet: bring in a whole one from a file. */
@Composable
private fun BringIn(onImport: (String) -> Unit) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) scope.launch {
            // An unreadable file goes on as empty text, which is reported like any other bad file
            onImport(withContext(Dispatchers.IO) { runCatching { ctx.contentResolver.openInputStream(uri)?.use { it.readBytes().toString(Charsets.UTF_8) } }.getOrNull() }.orEmpty())
        }
    }
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        EmptyState(Icons.Outlined.Cake, "Bring in your birthday list", "Choose the greetings import file, or add people one at a time.")
        LineButton({ runCatching { pick.launch(arrayOf("application/json", "text/plain", "application/octet-stream")) } }, Modifier.offset(y = (-24).dp)) { Say("Choose a file", Icons.Outlined.FileUpload) }
    }
}
