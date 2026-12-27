package org.ananthan.notes.ui.greetings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.PersonRemove
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import java.time.Month
import java.time.format.TextStyle
import java.util.Locale
import org.ananthan.notes.greetings.GreetingHoliday
import org.ananthan.notes.greetings.GreetingPerson
import org.ananthan.notes.greetings.GreetingsState
import org.ananthan.notes.greetings.contactKey
import org.ananthan.notes.ui.common.Chip
import org.ananthan.notes.ui.common.ChoiceField
import org.ananthan.notes.ui.common.DayField
import org.ananthan.notes.ui.common.MainButton
import org.ananthan.notes.ui.common.Say
import org.ananthan.notes.ui.common.Sheet
import org.ananthan.notes.ui.common.Tick
import org.ananthan.notes.ui.common.WordField
import org.ananthan.notes.ui.theme.tones

/** Someone on the list, or a new one. [typed] is what was changed and not saved; the screen holds it, so a sheet swiped away loses nothing. */
@Composable
fun PersonSheet(person: GreetingPerson, typed: GreetingPerson?, onType: (GreetingPerson?) -> Unit, s: GreetingsState, onSave: (GreetingPerson, (String?) -> Unit) -> Unit, onRemove: () -> Unit, onClose: () -> Unit) {
    val new = person.id.isEmpty()
    Sheet(onClose, if (new) "Add a person" else person.shownName, tools = {
        if (typed != null) TextButton({ onType(null) }) { Text(if (new) "Clear" else "Undo changes") }
        if (!new) IconButton(onRemove, Modifier.size(44.dp)) { Icon(Icons.Outlined.PersonRemove, "Remove ${person.shownName}", Modifier.size(21.dp), tint = MaterialTheme.colorScheme.error) }
    }) { PersonForm(typed ?: person, { onType(it.takeIf { it != person }) }, s, changed = typed != null, onSave) { onType(null); onClose() } }
}

@Composable
fun HolidaySheet(holiday: GreetingHoliday, typed: GreetingHoliday?, onType: (GreetingHoliday?) -> Unit, onSave: (GreetingHoliday, Boolean, (String?) -> Unit) -> Unit, onDelete: () -> Unit, onClose: () -> Unit) {
    val new = holiday.id.isEmpty()
    Sheet(onClose, if (new) "Add a holiday" else holiday.name, tools = {
        if (typed != null) TextButton({ onType(null) }) { Text(if (new) "Clear" else "Undo changes") }
        if (!new) IconButton(onDelete, Modifier.size(44.dp)) { Icon(Icons.Outlined.DeleteOutline, "Delete ${holiday.name}", Modifier.size(21.dp), tint = MaterialTheme.colorScheme.error) }
    }) { HolidayForm(typed ?: holiday, { onType(it.takeIf { it != holiday }) }, changed = typed != null, onSave) { onType(null); onClose() } }
}

@Composable
private fun Hint(text: String, warning: Boolean = false) =
    Text(text, style = MaterialTheme.typography.bodySmall, color = if (warning) MaterialTheme.tones.due else MaterialTheme.colorScheme.onSurfaceVariant)

@Composable
private fun SaveButton(error: String?, saving: Boolean, enabled: Boolean, onClick: () -> Unit) {
    if (error != null) Text(error, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
    MainButton(onClick, Modifier.fillMaxWidth().padding(top = 6.dp), enabled = enabled && !saving) { Say(if (saving) "Saving…" else "Save") }
}

private val MONTHS = (1..12).map { Month.of(it).getDisplayName(TextStyle.FULL_STANDALONE, Locale.getDefault()) }

@Composable
fun ColumnScope.PersonForm(p: GreetingPerson, onChange: (GreetingPerson) -> Unit, s: GreetingsState, changed: Boolean, onSave: (GreetingPerson, (String?) -> Unit) -> Unit, onSaved: () -> Unit) {
    var error by remember { mutableStateOf<String?>(null) }
    var saving by remember { mutableStateOf(false) }
    val c = MaterialTheme.colorScheme
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        WordField("Name", p.name, { onChange(p.copy(name = it.take(80))) }, capital = KeyboardCapitalization.Words)
        WordField("What you call them", p.nickname, { onChange(p.copy(nickname = it.take(80))) }, capital = KeyboardCapitalization.Words)
        WordField("Contact on the phone", p.contact, { onChange(p.copy(contact = it.take(120))) }, capital = KeyboardCapitalization.Words)
        val key = contactKey(p.contact)
        if (key.isNotEmpty() && s.contacts.none { contactKey(it) == key }) {
            val near = s.contacts.filter { it.contains(p.contact.trim(), ignoreCase = true) }.take(4)
            if (near.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { near.forEach { n -> Chip(false, { onChange(p.copy(contact = n)) }, n) } }
            if (s.contacts.isNotEmpty()) Hint("This isn’t in your saved phone list. It must match the name in WhatsApp exactly.", warning = true)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            ChoiceField("Birthday month", MONTHS.getOrNull(p.month - 1).orEmpty(), MONTHS, { m -> onChange(p.copy(month = MONTHS.indexOf(m) + 1, day = if (m.isEmpty()) 0 else p.day)) }, Modifier.weight(2f), none = "Not set")
            WordField("Day", if (p.day == 0) "" else "${p.day}", { t -> onChange(p.copy(day = t.filter(Char::isDigit).take(2).toIntOrNull() ?: 0)) }, Modifier.weight(1f), keyboard = KeyboardType.Number)
        }
        Tick("This is a child, and the contact is the parent or guardian", p.isChild, { onChange(p.copy(isChild = it)) })
        if (!p.isChild && s.holidays.isNotEmpty()) Column {
            Text("Holidays that apply", style = MaterialTheme.typography.titleSmall, color = c.onSurfaceVariant)
            s.holidays.forEach { h -> Tick(h.name, h.id in p.holidays, { on -> onChange(p.copy(holidays = if (on) p.holidays + h.id else p.holidays - h.id)) }) }
        }
        WordField("Note", p.note, { onChange(p.copy(note = it.take(1000))) }, capital = KeyboardCapitalization.Sentences, lines = 2)
        SaveButton(error, saving, p.name.isNotBlank() && changed) {
            saving = true; error = null
            onSave(p) { problem -> saving = false; if (problem == null) onSaved() else error = problem }
        }
    }
}

@Composable
fun ColumnScope.HolidayForm(h: GreetingHoliday, onChange: (GreetingHoliday) -> Unit, changed: Boolean, onSave: (GreetingHoliday, Boolean, (String?) -> Unit) -> Unit, onSaved: () -> Unit) {
    var everyone by rememberSaveable { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var saving by remember { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        WordField("Holiday", h.name, { onChange(h.copy(name = it.take(80))) }, capital = KeyboardCapitalization.Words)
        DayField("Date", h.date, { onChange(h.copy(date = it)) }, none = "Choose the day")
        Tick("Same date every year", h.repeats, { onChange(h.copy(repeats = it)) })
        if (!h.repeats) Hint("For holidays that move, such as Eid or Diwali, set the new date each year.")
        WordField("A message in your words", h.sample, { onChange(h.copy(sample = it.take(500))) }, capital = KeyboardCapitalization.Sentences, hint = "Happy Diwali! Hope you and the family have a great one", lines = 3)
        Hint("It sets the tone. Each person gets their own wording.")
        if (h.id.isEmpty()) Tick("Tick this for everyone now (not children)", everyone, { everyone = it })
        SaveButton(error, saving, h.name.isNotBlank() && h.date.isNotEmpty() && changed) {
            saving = true; error = null
            onSave(h, everyone) { problem -> saving = false; if (problem == null) onSaved() else error = problem }
        }
    }
}
