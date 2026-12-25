package org.ananthan.notes.ui.greetings

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.Undo
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Cake
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.PrimaryTabRow
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.ananthan.notes.greetings.ComingUp
import org.ananthan.notes.greetings.GreetingHoliday
import org.ananthan.notes.greetings.GreetingPerson
import org.ananthan.notes.greetings.GreetingsState
import org.ananthan.notes.greetings.SentGreeting
import org.ananthan.notes.greetings.comingUp
import org.ananthan.notes.greetings.gets
import org.ananthan.notes.greetings.next
import org.ananthan.notes.greetings.nextBirthday
import org.ananthan.notes.ui.common.EmptyState
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale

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

private fun day(d: LocalDate, pattern: String) = d.format(DateTimeFormatter.ofPattern(pattern, Locale.CANADA))
internal fun fullDay(date: String) = runCatching { day(LocalDate.parse(date), "MMM d, yyyy") }.getOrDefault(date)

/** Greetings: who gets birthday and holiday messages, which holidays, and what was sent. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun GreetingsScreen(ui: GreetingsUi, a: GreetingsActions, start: GreetingsTab = GreetingsTab.People) {
    val snackbar = remember { SnackbarHostState() }
    var tab by rememberSaveable { mutableStateOf(start) }
    var query by rememberSaveable { mutableStateOf("") }
    var showRemoved by rememberSaveable { mutableStateOf(false) }
    var person by remember { mutableStateOf<GreetingPerson?>(null) }
    var holiday by remember { mutableStateOf<GreetingHoliday?>(null) }
    var deleting by remember { mutableStateOf<GreetingHoliday?>(null) }
    LaunchedEffect(ui.message) { ui.message?.let { snackbar.showSnackbar(it); a.onMessageShown() } }
    val s = ui.state

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = { SnackbarHost(snackbar) },
        floatingActionButton = {
            if (s != null && tab != GreetingsTab.Sent) ExtendedFloatingActionButton(
                onClick = { if (tab == GreetingsTab.People) person = GreetingPerson() else holiday = GreetingHoliday() },
                containerColor = MaterialTheme.colorScheme.primary, contentColor = MaterialTheme.colorScheme.onPrimary, shape = RoundedCornerShape(50),
                icon = { Icon(Icons.Outlined.Add, null) }, text = { Text(if (tab == GreetingsTab.People) "Add person" else "Add holiday") })
        },
    ) { pad ->
        PullToRefreshBox(ui.refreshing && s != null, onRefresh = a.onRefresh, modifier = Modifier.padding(pad).fillMaxSize()) {
            LazyColumn(contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 110.dp), verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxSize()) {
                item(key = "header") { Header(s, a) }
                if (ui.error != null) item(key = "error") {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(ui.error, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
                        TextButton(onClick = a.onRefresh, enabled = !ui.refreshing) { Text("Try again") }
                    }
                }
                if (s == null) {
                    if (ui.refreshing) item(key = "loading") { LinearProgressIndicator(Modifier.fillMaxWidth().padding(top = 12.dp)) }
                    return@LazyColumn
                }
                val today = runCatching { LocalDate.parse(s.today) }.getOrDefault(LocalDate.now())
                val soon = comingUp(s)
                if (soon.isNotEmpty()) item(key = "soon") { SoonCard(soon, today) }
                item(key = "tabs") {
                    PrimaryTabRow(tab.ordinal, containerColor = MaterialTheme.colorScheme.background) {
                        GreetingsTab.entries.forEach { t -> androidx.compose.material3.Tab(tab == t, onClick = { tab = t }, text = { Text(t.label) }) }
                    }
                }
                when (tab) {
                    GreetingsTab.People -> people(s, today, query, { query = it }, showRemoved, { showRemoved = it }, a) { person = it }
                    GreetingsTab.Holidays -> holidays(s, today, a, onEdit = { holiday = it }, onDelete = { deleting = it })
                    GreetingsTab.Sent -> {
                        if (s.sent.isEmpty()) item(key = "none-sent") { EmptyState(Icons.Outlined.Cake, "Nothing sent yet", "Messages will be listed here once they’re sent.") }
                        items(s.sent, key = { "sent-" + it.id }) { SentRow(it) }
                    }
                }
            }
        }
    }

    if (s != null) {
        person?.let { p -> PersonSheet(p, s, a.onSavePerson) { person = null } }
        holiday?.let { h -> HolidaySheet(h, a.onSaveHoliday) { holiday = null } }
    }
    deleting?.let { h ->
        AlertDialog(
            onDismissRequest = { deleting = null },
            title = { Text("Delete ${h.name}?") },
            text = { Text("It is also unticked for everyone. This can’t be undone.") },
            confirmButton = { TextButton(onClick = { deleting = null; a.onDeleteHoliday(h) }) { Text("Delete", color = MaterialTheme.colorScheme.error) } },
            dismissButton = { TextButton(onClick = { deleting = null }) { Text("Cancel") } },
        )
    }
}

@Composable
private fun Header(s: GreetingsState?, a: GreetingsActions) {
    Row(Modifier.statusBarsPadding().padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        IconButton(onClick = a.onBack) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Back") }
        Text("Greetings", style = MaterialTheme.typography.headlineSmall, modifier = Modifier.weight(1f).padding(start = 4.dp))
        if (s != null) {
            Text(if (s.paused) "Paused" else "Sending is on", style = MaterialTheme.typography.labelLarge,
                color = if (s.paused) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.secondary, modifier = Modifier.padding(end = 8.dp))
            Switch(!s.paused, onCheckedChange = { a.onPause(!it) }, modifier = Modifier.semantics { contentDescription = "Send messages" })
        }
    }
}

@Composable
private fun Panel(onClick: (() -> Unit)? = null, content: @Composable () -> Unit) {
    Surface(shape = RoundedCornerShape(16.dp), color = MaterialTheme.colorScheme.surfaceContainerLowest,
        modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier).padding(16.dp)) { content() }
    }
}

@Composable
private fun SoonCard(soon: List<ComingUp>, today: LocalDate) {
    Surface(shape = RoundedCornerShape(18.dp), color = MaterialTheme.colorScheme.primaryContainer, contentColor = MaterialTheme.colorScheme.onPrimaryContainer, modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            soon.forEach { u ->
                val days = ChronoUnit.DAYS.between(today, u.date)
                val whenText = when (days) { 0L -> "Today"; 1L -> "Tomorrow"; else -> "In $days days" }
                Row {
                    Icon(Icons.Outlined.Cake, null, Modifier.padding(top = 2.dp).size(20.dp))
                    Column(Modifier.padding(start = 12.dp)) {
                        Text(u.names.take(2).joinToString(", ") + if (u.names.size > 2) " +${u.names.size - 2}" else "", style = MaterialTheme.typography.titleMedium)
                        Text("$whenText, ${day(u.date, "EEE, MMM d")}. ${u.messages} message${if (u.messages == 1) "" else "s"}", style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        }
    }
}

private fun LazyListScope.people(
    s: GreetingsState, today: LocalDate, query: String, onQuery: (String) -> Unit, showRemoved: Boolean, onShowRemoved: (Boolean) -> Unit,
    a: GreetingsActions, onEdit: (GreetingPerson) -> Unit,
) {
    if (s.people.isEmpty()) { item(key = "import") { ImportPanel(a.onImport) }; return }
    val q = query.trim()
    val removed = s.people.count { it.removed }
    val shown = s.people.filter { it.removed == showRemoved && (q.isEmpty() || listOf(it.name, it.nickname, it.contact).any { x -> x.contains(q, ignoreCase = true) }) }
        .sortedBy { it.nextBirthday(today) ?: LocalDate.MAX }
    item(key = "search") {
        OutlinedTextField(query, onQuery, Modifier.fillMaxWidth(), singleLine = true, shape = RoundedCornerShape(14.dp), placeholder = { Text("Search people") },
            leadingIcon = { Icon(Icons.Outlined.Search, null) },
            trailingIcon = { if (query.isNotEmpty()) IconButton(onClick = { onQuery("") }) { Icon(Icons.Outlined.Close, "Clear search") } })
    }
    if (removed > 0 || showRemoved) item(key = "removed") { FilterChip(showRemoved, onClick = { onShowRemoved(!showRemoved) }, label = { Text("Removed $removed") }) }
    if (shown.isEmpty()) item(key = "nobody") {
        Text(if (q.isNotEmpty()) "Nobody matches that." else if (showRemoved) "Nobody removed." else "No people yet.",
            color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(24.dp))
    }
    items(shown, key = { "person-" + it.id }) { p -> PersonRow(p, s.holidays, a, onEdit) }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PersonRow(p: GreetingPerson, holidays: List<GreetingHoliday>, a: GreetingsActions, onEdit: (GreetingPerson) -> Unit) {
    Panel(onClick = if (p.removed) null else ({ onEdit(p) })) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(p.shownName + if (p.nickname.isNotBlank() && p.nickname != p.name) " (${p.name})" else "", style = MaterialTheme.typography.titleMedium)
                val birthday = if (p.month in 1..12 && p.day > 0) runCatching { day(LocalDate.of(2028, p.month, p.day), "MMM d") }.getOrNull() else null
                Text(birthday ?: "No birthday set", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                if (p.contact.isNotBlank()) Text("${if (p.isChild) "Parent" else "Contact"}: ${p.contact}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                else Text("No contact, so no messages", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
            }
            if (p.removed) TextButton(onClick = { a.onRemove(p, false) }) {
                Icon(Icons.AutoMirrored.Outlined.Undo, null, Modifier.size(18.dp)); Spacer(Modifier.width(4.dp)); Text("Add back")
            } else IconButton(onClick = { a.onRemove(p, true) }) { Icon(Icons.Outlined.Delete, "Remove ${p.shownName}", tint = MaterialTheme.colorScheme.outline) }
        }
        if (p.note.isNotBlank()) Text(p.note, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 4.dp))
        if (!p.removed && !p.isChild && holidays.isNotEmpty()) FlowRow(Modifier.padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            holidays.forEach { h -> val on = h.id in p.holidays; FilterChip(on, onClick = { a.onTick(p, h, !on) }, label = { Text(h.name) }) }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
private fun LazyListScope.holidays(s: GreetingsState, today: LocalDate, a: GreetingsActions, onEdit: (GreetingHoliday) -> Unit, onDelete: (GreetingHoliday) -> Unit) {
    val adults = s.people.filter { !it.removed && !it.isChild }
    if (s.holidays.isEmpty()) item(key = "no-holidays") { EmptyState(Icons.Outlined.Cake, "No holidays yet", "Add one, then tick who it applies to.") }
    items(s.holidays, key = { "holiday-" + it.id }) { h ->
        Panel(onClick = { onEdit(h) }) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(h.name, style = MaterialTheme.typography.titleMedium)
                    val next = h.next(today)
                    Text(if (next != null) day(next, "MMM d, yyyy") + (if (h.repeats) ", every year" else "") else "${fullDay(h.date)} has passed. Set the next date.",
                        style = MaterialTheme.typography.bodySmall, color = if (next != null) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.error)
                }
                IconButton(onClick = { onDelete(h) }) { Icon(Icons.Outlined.Delete, "Delete ${h.name}", tint = MaterialTheme.colorScheme.outline) }
            }
            if (h.sample.isNotBlank()) Surface(shape = RoundedCornerShape(12.dp), color = MaterialTheme.colorScheme.secondaryContainer, modifier = Modifier.padding(top = 8.dp)) {
                Text(h.sample, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(12.dp))
            }
            Text("Ticked for ${adults.count { it.gets(h) }} of ${adults.size}", style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 10.dp))
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = { a.onTickAll(h, true) }) { Text("Tick everyone") }
                TextButton(onClick = { a.onTickAll(h, false) }) { Text("Clear all") }
            }
        }
    }
}

@Composable
private fun SentRow(m: SentGreeting) = Panel {
    Text(m.contact, style = MaterialTheme.typography.titleMedium)
    Text(listOf(m.occasion, fullDay(m.date)).filter { it.isNotBlank() }.joinToString(", "), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    Spacer(Modifier.height(6.dp))
    Text(m.text, style = MaterialTheme.typography.bodyMedium)
    val label = when (m.status) { "sent" -> "Sent"; "failed" -> "Not sent"; "already_wished" -> "Already wished"; else -> "Not confirmed" }
    Text(label + if (m.detail.isNotBlank()) ": ${m.detail}" else "", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold,
        color = if (m.status == "sent") MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.tertiary, modifier = Modifier.padding(top = 6.dp))
}

@Composable
private fun ImportPanel(onImport: (String) -> Unit) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) scope.launch {
            // An unreadable file goes on as empty text, which is reported like any other bad file
            onImport(withContext(Dispatchers.IO) { runCatching { ctx.contentResolver.openInputStream(uri)?.use { it.readBytes().toString(Charsets.UTF_8) } }.getOrNull() }.orEmpty())
        }
    }
    Panel {
        Text("Bring in your birthday list", style = MaterialTheme.typography.titleMedium)
        Text("Choose the greetings import file, or add people one at a time.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        OutlinedButton(onClick = { runCatching { pick.launch(arrayOf("application/json", "text/plain", "application/octet-stream")) } }, modifier = Modifier.padding(top = 10.dp)) { Text("Choose a file") }
    }
}
