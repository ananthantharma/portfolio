package org.ananthan.notes.ui.greetings

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenu
import androidx.compose.material3.ExposedDropdownMenuAnchorType
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import org.ananthan.notes.greetings.GreetingHoliday
import org.ananthan.notes.greetings.GreetingPerson
import org.ananthan.notes.greetings.GreetingsState
import org.ananthan.notes.greetings.contactKey
import java.time.Instant
import java.time.LocalDate
import java.time.Month
import java.time.ZoneOffset
import java.time.format.TextStyle
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PersonSheet(person: GreetingPerson, s: GreetingsState, onSave: (GreetingPerson, (String?) -> Unit) -> Unit, onClose: () -> Unit) {
    ModalBottomSheet(onDismissRequest = onClose, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) { PersonForm(person, s, onSave, onClose) }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HolidaySheet(holiday: GreetingHoliday, onSave: (GreetingHoliday, Boolean, (String?) -> Unit) -> Unit, onClose: () -> Unit) {
    ModalBottomSheet(onDismissRequest = onClose, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) { HolidayForm(holiday, onSave, onClose) }
}

@Composable
private fun Form(title: String, content: @Composable () -> Unit) {
    Column(Modifier.verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).navigationBarsPadding().padding(bottom = 16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(title, style = MaterialTheme.typography.titleLarge)
        content()
    }
}

@Composable
private fun Check(text: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().toggleable(checked, role = Role.Checkbox, onValueChange = onChange).padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        Checkbox(checked, onCheckedChange = null)
        Text(text, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.padding(start = 12.dp))
    }
}

@Composable
private fun Hint(text: String, warning: Boolean = false) =
    Text(text, style = MaterialTheme.typography.bodySmall, color = if (warning) MaterialTheme.colorScheme.tertiary else MaterialTheme.colorScheme.onSurfaceVariant)

@Composable
private fun SaveButton(error: String?, saving: Boolean, enabled: Boolean, onClick: () -> Unit) {
    if (error != null) Text(error, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyMedium)
    Button(onClick, Modifier.fillMaxWidth(), enabled = enabled && !saving) { Text(if (saving) "Saving…" else "Save") }
}

@Composable
fun PersonForm(person: GreetingPerson, s: GreetingsState, onSave: (GreetingPerson, (String?) -> Unit) -> Unit, onClose: () -> Unit) {
    var p by remember { mutableStateOf(person) }
    var error by remember { mutableStateOf<String?>(null) }
    var saving by remember { mutableStateOf(false) }
    Form(if (person.id.isEmpty()) "Add a person" else "Edit ${person.shownName}") {
        OutlinedTextField(p.name, { p = p.copy(name = it.take(80)) }, Modifier.fillMaxWidth(), singleLine = true, label = { Text("Name") })
        OutlinedTextField(p.nickname, { p = p.copy(nickname = it.take(80)) }, Modifier.fillMaxWidth(), singleLine = true, label = { Text("What I call them") })
        OutlinedTextField(p.contact, { p = p.copy(contact = it.take(120)) }, Modifier.fillMaxWidth(), singleLine = true, label = { Text("Phone contact") })
        val typed = contactKey(p.contact)
        val known = s.contacts.any { contactKey(it) == typed }
        if (typed.isNotEmpty() && !known) {
            s.contacts.filter { it.contains(p.contact.trim(), ignoreCase = true) }.take(4).forEach { c ->
                Text(c, color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.bodyLarge,
                    modifier = Modifier.fillMaxWidth().clickable { p = p.copy(contact = c) }.padding(vertical = 10.dp, horizontal = 12.dp))
            }
            if (s.contacts.isNotEmpty()) Hint("This isn’t in your saved phone list. It must match the name in WhatsApp exactly.", warning = true)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            MonthField(p.month, { p = p.copy(month = it, day = if (it == 0) 0 else p.day) }, Modifier.weight(2f))
            OutlinedTextField(if (p.day == 0) "" else "${p.day}", { t -> p = p.copy(day = t.filter(Char::isDigit).take(2).toIntOrNull() ?: 0) }, Modifier.weight(1f), singleLine = true,
                label = { Text("Day") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
        }
        Check("This is a child, and the contact is the parent or guardian", p.isChild) { p = p.copy(isChild = it) }
        if (!p.isChild && s.holidays.isNotEmpty()) Column {
            Text("Holidays that apply", style = MaterialTheme.typography.labelLarge)
            s.holidays.forEach { h -> Check(h.name, h.id in p.holidays) { on -> p = p.copy(holidays = if (on) p.holidays + h.id else p.holidays - h.id) } }
        }
        OutlinedTextField(p.note, { p = p.copy(note = it.take(1000)) }, Modifier.fillMaxWidth(), minLines = 2, label = { Text("Note") })
        SaveButton(error, saving, p.name.isNotBlank()) {
            saving = true; error = null
            onSave(p) { problem -> saving = false; if (problem == null) onClose() else error = problem }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun MonthField(month: Int, onChange: (Int) -> Unit, modifier: Modifier) {
    var open by remember { mutableStateOf(false) }
    fun label(m: Int) = if (m in 1..12) Month.of(m).getDisplayName(TextStyle.FULL, Locale.CANADA) else "Not set"
    ExposedDropdownMenuBox(open, { open = it }, modifier) {
        OutlinedTextField(label(month), {}, Modifier.fillMaxWidth().menuAnchor(ExposedDropdownMenuAnchorType.PrimaryNotEditable), readOnly = true, singleLine = true,
            label = { Text("Birthday month") }, trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(open) })
        ExposedDropdownMenu(open, { open = false }) {
            (0..12).forEach { m -> DropdownMenuItem(text = { Text(label(m)) }, onClick = { onChange(m); open = false }) }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HolidayForm(holiday: GreetingHoliday, onSave: (GreetingHoliday, Boolean, (String?) -> Unit) -> Unit, onClose: () -> Unit) {
    var h by remember { mutableStateOf(holiday) }
    var everyone by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var saving by remember { mutableStateOf(false) }
    var picking by remember { mutableStateOf(false) }
    Form(if (holiday.id.isEmpty()) "Add a holiday" else "Edit ${holiday.name}") {
        OutlinedTextField(h.name, { h = h.copy(name = it.take(80)) }, Modifier.fillMaxWidth(), singleLine = true, label = { Text("Holiday") }, placeholder = { Text("Diwali") })
        Box {
            OutlinedTextField(if (h.date.isEmpty()) "" else fullDay(h.date), {}, Modifier.fillMaxWidth(), readOnly = true, singleLine = true, label = { Text("Date") },
                trailingIcon = { Icon(Icons.Outlined.CalendarMonth, null) })
            Box(Modifier.matchParentSize().clickable(onClickLabel = "Choose the date") { picking = true })
        }
        Check("Same date every year", h.repeats) { h = h.copy(repeats = it) }
        if (!h.repeats) Hint("For holidays that move, such as Eid or Diwali, set the new date each year.")
        OutlinedTextField(h.sample, { h = h.copy(sample = it.take(500)) }, Modifier.fillMaxWidth(), minLines = 3, label = { Text("Sample message") },
            placeholder = { Text("Happy Diwali! Hope you and the family have a great one") })
        Hint("Sets the tone. Each person gets their own wording.")
        if (holiday.id.isEmpty()) Check("Tick this for everyone now (not children)", everyone) { everyone = it }
        SaveButton(error, saving, h.name.isNotBlank() && h.date.isNotEmpty()) {
            saving = true; error = null
            onSave(h, everyone) { problem -> saving = false; if (problem == null) onClose() else error = problem }
        }
    }
    if (picking) {
        val state = rememberDatePickerState(initialSelectedDateMillis = runCatching { LocalDate.parse(h.date).atStartOfDay().toInstant(ZoneOffset.UTC).toEpochMilli() }.getOrNull())
        DatePickerDialog(
            onDismissRequest = { picking = false },
            confirmButton = {
                TextButton(onClick = {
                    state.selectedDateMillis?.let { h = h.copy(date = Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate().toString()) }
                    picking = false
                }) { Text("OK") }
            },
            dismissButton = { TextButton(onClick = { picking = false }) { Text("Cancel") } },
        ) { DatePicker(state) }
    }
}
