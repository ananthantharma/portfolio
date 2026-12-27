package org.ananthan.notes.ui.common

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ArrowUpward
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenu
import androidx.compose.material3.ExposedDropdownMenuAnchorType
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.FloatingActionButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import org.ananthan.notes.ui.theme.figures
import org.ananthan.notes.ui.theme.isDark
import org.ananthan.notes.ui.theme.tones

val ButtonShape = RoundedCornerShape(12.dp)

/** The one thing to do here. */
@Composable
fun MainButton(onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true, content: @Composable RowScope.() -> Unit) =
    Button(onClick, modifier.heightIn(min = 46.dp), enabled, shape = ButtonShape, elevation = null, contentPadding = PaddingValues(horizontal = 18.dp, vertical = 8.dp),
        colors = ButtonDefaults.buttonColors(disabledContainerColor = MaterialTheme.colorScheme.surfaceContainerHighest, disabledContentColor = MaterialTheme.colorScheme.outline), content = content)

/** Something else you can do. */
@Composable
fun LineButton(onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true, danger: Boolean = false, content: @Composable RowScope.() -> Unit) =
    androidx.compose.material3.OutlinedButton(onClick, modifier.heightIn(min = 46.dp), enabled, shape = ButtonShape, border = BorderStroke(1.dp, MaterialTheme.tones.edge),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
        colors = ButtonDefaults.outlinedButtonColors(contentColor = if (danger) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface), content = content)

/** A quieter main button, in the accent's own soft green. */
@Composable
fun SoftButton(onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true, padding: PaddingValues = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
    content: @Composable RowScope.() -> Unit) =
    Button(onClick, modifier.heightIn(min = 44.dp), enabled, shape = ButtonShape, elevation = null, contentPadding = padding,
        colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.secondaryContainer, contentColor = MaterialTheme.colorScheme.onSecondaryContainer), content = content)

/** An icon and words, for inside a button. */
@Composable
fun RowScope.Say(text: String, icon: ImageVector? = null) {
    if (icon != null) { Icon(icon, null, Modifier.size(18.dp)); Spacer(Modifier.width(8.dp)) }
    Text(text, maxLines = 1, overflow = TextOverflow.Ellipsis)
}

/** The round-cornered button floating over a list: adds something. */
@Composable
fun AddButton(icon: ImageVector, label: String, onClick: () -> Unit, modifier: Modifier = Modifier) =
    FloatingActionButton(onClick, modifier.size(54.dp), shape = RoundedCornerShape(17.dp), containerColor = MaterialTheme.colorScheme.primary, contentColor = MaterialTheme.colorScheme.onPrimary,
        elevation = FloatingActionButtonDefaults.elevation(3.dp, 5.dp, 3.dp, 4.dp)) { Icon(icon, label, Modifier.size(24.dp)) }

/** A field in a form: soft, with its name inside and a green ring while you type. */
@Composable
fun Field(
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    readOnly: Boolean = false,
    textStyle: TextStyle = MaterialTheme.typography.bodyLarge,
    label: (@Composable () -> Unit)? = null,
    placeholder: (@Composable () -> Unit)? = null,
    leadingIcon: (@Composable () -> Unit)? = null,
    trailingIcon: (@Composable () -> Unit)? = null,
    prefix: (@Composable () -> Unit)? = null,
    supportingText: (@Composable () -> Unit)? = null,
    isError: Boolean = false,
    visualTransformation: VisualTransformation = VisualTransformation.None,
    keyboardOptions: KeyboardOptions = KeyboardOptions.Default,
    keyboardActions: KeyboardActions = KeyboardActions.Default,
    singleLine: Boolean = false,
    maxLines: Int = if (singleLine) 1 else Int.MAX_VALUE,
    minLines: Int = 1,
) {
    val source = remember { MutableInteractionSource() }
    val focused by source.collectIsFocusedAsState()
    val c = MaterialTheme.colorScheme
    val clear = Color.Transparent
    val box = Modifier.fillMaxWidth().border(1.5.dp, if (isError) c.error else if (focused) c.primary else clear, ButtonShape)
    val field: @Composable (Modifier) -> Unit = { m ->
        TextField(
            value, onValueChange, m.then(box), enabled, readOnly, textStyle, label = label, placeholder = placeholder, leadingIcon = leadingIcon, trailingIcon = trailingIcon, prefix = prefix,
            isError = isError, visualTransformation = visualTransformation, keyboardOptions = keyboardOptions, keyboardActions = keyboardActions,
            singleLine = singleLine, maxLines = maxLines, minLines = minLines, interactionSource = source, shape = ButtonShape,
            colors = TextFieldDefaults.colors(
                focusedContainerColor = c.surfaceVariant, unfocusedContainerColor = c.surfaceVariant, disabledContainerColor = c.surfaceVariant.copy(alpha = 0.6f), errorContainerColor = c.surfaceVariant,
                focusedIndicatorColor = clear, unfocusedIndicatorColor = clear, disabledIndicatorColor = clear, errorIndicatorColor = clear,
                unfocusedLabelColor = c.onSurfaceVariant, focusedPlaceholderColor = c.outline, unfocusedPlaceholderColor = c.outline,
            ),
        )
    }
    if (supportingText == null) field(modifier)
    else Column(modifier) {
        field(Modifier)
        Box(Modifier.padding(start = 14.dp, top = 4.dp)) {
            CompositionLocalProvider(LocalTextStyle provides MaterialTheme.typography.labelMedium, LocalContentColor provides if (isError) c.error else c.onSurfaceVariant) { supportingText() }
        }
    }
}

/** One slim line to search with. */
@Composable
fun SearchField(value: String, onValueChange: (String) -> Unit, hint: String, modifier: Modifier = Modifier, onSearch: () -> Unit = {},
    behind: Color = MaterialTheme.colorScheme.surfaceVariant) {
    val c = MaterialTheme.colorScheme
    BasicTextField(
        value, onValueChange, modifier.fillMaxWidth().semantics { contentDescription = hint }, singleLine = true, textStyle = MaterialTheme.typography.bodyLarge.copy(color = c.onSurface),
        cursorBrush = SolidColor(c.primary), keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search), keyboardActions = KeyboardActions(onSearch = { onSearch() }),
        decorationBox = { field ->
            Row(Modifier.height(44.dp).clip(ButtonShape).background(behind).padding(start = 13.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Outlined.Search, null, Modifier.size(19.dp), tint = c.outline)
                Box(Modifier.weight(1f).padding(start = 10.dp, end = 6.dp), contentAlignment = Alignment.CenterStart) {
                    if (value.isEmpty()) Text(hint, style = MaterialTheme.typography.bodyLarge, color = c.outline, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    field()
                }
                if (value.isNotEmpty()) IconButton({ onValueChange("") }, Modifier.size(44.dp)) { Icon(Icons.Outlined.Close, "Clear the search", Modifier.size(18.dp), tint = c.onSurfaceVariant) }
            }
        },
    )
}

/** Something to choose or to narrow a list with; [count] says how much it holds. */
@Composable
fun Chip(selected: Boolean, onClick: () -> Unit, label: String, modifier: Modifier = Modifier, icon: ImageVector? = null, count: Int? = null, more: ImageVector? = null,
    ink: Color? = null, enabled: Boolean = true) {
    val c = MaterialTheme.colorScheme
    // Bounded, so that a long name is cut short also on a line that scrolls sideways; and never narrower than a finger, or it wouldn't line up
    Surface(selected, onClick, modifier.widthIn(min = 48.dp, max = 280.dp).height(34.dp), enabled, RoundedCornerShape(10.dp),
        color = if (selected) c.primaryContainer else c.surface, contentColor = if (selected) c.onPrimaryContainer else c.onSurface,
        border = BorderStroke(1.dp, if (selected) Color.Transparent else MaterialTheme.tones.edge)) {
        Row(Modifier.padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally)) {
            if (icon != null) Icon(icon, null, Modifier.size(17.dp), tint = ink ?: if (selected) c.onPrimaryContainer else c.onSurfaceVariant)
            Text(label, style = MaterialTheme.typography.labelLarge, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
            if (count != null) Text("$count", style = MaterialTheme.typography.labelMedium, color = ink ?: if (selected) c.onPrimaryContainer else c.onSurfaceVariant)
            if (more != null) Icon(more, null, Modifier.size(18.dp), tint = if (selected) c.onPrimaryContainer else c.onSurfaceVariant)
        }
    }
}

/** Chips on one line that scrolls sideways when they don't fit. */
@Composable
fun ChipLine(modifier: Modifier = Modifier, side: Int = 16, content: @Composable RowScope.() -> Unit) =
    Row(modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = side.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically, content)

/** Two to four choices side by side, one of them on. */
@Composable
fun <T> Segments(options: List<T>, chosen: T?, onChoose: (T) -> Unit, modifier: Modifier = Modifier, small: Boolean = false, label: (T) -> String) {
    val c = MaterialTheme.colorScheme
    val chosenColor = if (MaterialTheme.isDark) c.surfaceContainerHighest else c.surfaceContainerLowest
    // Not clipped, so a tap just outside the strip still counts
    Row(modifier.background(c.surfaceVariant, RoundedCornerShape(12.dp)).padding(3.dp), verticalAlignment = Alignment.CenterVertically) {
        options.forEach { o ->
            val on = o == chosen
            Surface(selected = on, onClick = { onChoose(o) }, modifier = Modifier.weight(1f).height(if (small) 30.dp else 38.dp), shape = RoundedCornerShape(9.dp),
                color = if (on) chosenColor else Color.Transparent, contentColor = if (on) c.onSurface else c.onSurfaceVariant, shadowElevation = if (on) 1.dp else 0.dp) {
                Box(Modifier.padding(horizontal = 4.dp), contentAlignment = Alignment.Center) {
                    Text(label(o), style = if (small) MaterialTheme.typography.labelMedium else MaterialTheme.typography.labelLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }
    }
}

/** A hairline. */
@Composable
fun Line(modifier: Modifier = Modifier) = HorizontalDivider(modifier, thickness = 1.dp, color = MaterialTheme.colorScheme.outlineVariant)

/** A sheet from the bottom: name, a word of help, and what it is for. It always opens in full. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun Sheet(onDismiss: () -> Unit, title: String? = null, help: String? = null, scrolls: Boolean = true, tools: @Composable RowScope.() -> Unit = {}, content: @Composable ColumnScope.() -> Unit) {
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = MaterialTheme.colorScheme.surface,
        dragHandle = { SheetHandle() }) {
        SheetBody(title, help, scrolls, tools, content)
    }
}

@Composable
fun SheetHandle() = Box(Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 6.dp), contentAlignment = Alignment.Center) {
    Box(Modifier.size(width = 34.dp, height = 4.dp).clip(CircleShape).background(MaterialTheme.tones.edge))
}

/** What stands in a [Sheet]; on its own for pictures and previews. */
@Composable
fun SheetBody(title: String? = null, help: String? = null, scrolls: Boolean = true, tools: @Composable RowScope.() -> Unit = {}, content: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.fillMaxWidth().imePadding().navigationBarsPadding()) {
        if (title != null) Row(Modifier.fillMaxWidth().heightIn(min = 44.dp).padding(start = 20.dp, end = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(title, style = MaterialTheme.typography.headlineSmall, modifier = Modifier.weight(1f).semantics { heading() }, maxLines = 2, overflow = TextOverflow.Ellipsis)
            tools()
        }
        if (help != null) Text(help, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(start = 20.dp, end = 20.dp, bottom = 10.dp))
        Column(Modifier.weight(1f, fill = false).fillMaxWidth().then(if (scrolls) Modifier.verticalScroll(rememberScrollState()) else Modifier).padding(start = 20.dp, end = 20.dp, top = 4.dp, bottom = 16.dp), content = content)
    }
}

/**
 * A line to type in, docked over the tabs: Enter or the arrow sends it, and while it is empty the
 * quicker ways ([tools]) stand there instead.
 */
@Composable
fun Composer(value: String, onValueChange: (String) -> Unit, hint: String, onSend: () -> Unit, modifier: Modifier = Modifier, field: Modifier = Modifier, lines: Int = 1,
    lead: (@Composable () -> Unit)? = null, tools: @Composable RowScope.() -> Unit) {
    val c = MaterialTheme.colorScheme
    Column(modifier.fillMaxWidth().background(c.surface).imePadding()) {
        Line()
        BasicTextField(
            value, onValueChange, field.fillMaxWidth().padding(horizontal = 10.dp, vertical = 7.dp).semantics { contentDescription = hint }, singleLine = lines == 1, maxLines = lines,
            textStyle = MaterialTheme.typography.bodyLarge.copy(color = c.onSurface), cursorBrush = SolidColor(c.primary),
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Send),
            keyboardActions = KeyboardActions(onSend = { onSend() }),
            decorationBox = { inner ->
                Row(Modifier.heightIn(min = 44.dp).clip(RoundedCornerShape(14.dp)).background(c.surfaceVariant), verticalAlignment = Alignment.CenterVertically) {
                    if (lead != null) lead() else Spacer(Modifier.width(14.dp))
                    Box(Modifier.weight(1f).padding(end = 4.dp, top = 10.dp, bottom = 10.dp), contentAlignment = Alignment.CenterStart) {
                        if (value.isEmpty()) Text(hint, style = MaterialTheme.typography.bodyLarge, color = c.outline, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        inner()
                    }
                    if (value.isBlank()) tools()
                    AnimatedVisibility(value.isNotBlank(), enter = fadeIn() + scaleIn(initialScale = 0.7f), exit = fadeOut() + scaleOut(targetScale = 0.7f)) {
                        IconButton(onSend, Modifier.size(44.dp)) {
                            Box(Modifier.size(32.dp).clip(RoundedCornerShape(10.dp)).background(c.primary), contentAlignment = Alignment.Center) { Icon(Icons.Outlined.ArrowUpward, "Add", Modifier.size(19.dp), tint = c.onPrimary) }
                        }
                    }
                }
            },
        )
    }
}

/** A field that is one line of words: its name inside, and what to put right when it's wrong. */
@Composable
fun WordField(label: String, value: String, onValueChange: (String) -> Unit, modifier: Modifier = Modifier, keyboard: KeyboardType = KeyboardType.Text, capital: KeyboardCapitalization = KeyboardCapitalization.None,
    enabled: Boolean = true, wrong: String? = null, hint: String? = null, lines: Int = 1) =
    Field(value, onValueChange, modifier.fillMaxWidth(), enabled, label = { Text(label) }, placeholder = hint?.let { { Text(it) } }, isError = wrong != null, supportingText = wrong?.let { { Text(it) } },
        singleLine = lines == 1, minLines = lines, keyboardOptions = KeyboardOptions(keyboardType = keyboard, capitalization = capital, imeAction = if (lines == 1) ImeAction.Next else ImeAction.Default))

/** What opens under "More". Its line shows where it ends, also where white lies on white. */
@Composable
fun Menu(open: Boolean, onClose: () -> Unit, content: @Composable ColumnScope.() -> Unit) = DropdownMenu(open, onClose, shape = ButtonShape,
    containerColor = MaterialTheme.colorScheme.surfaceContainer, border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant), content = content)

@Composable
fun MenuRow(text: String, icon: ImageVector, danger: Boolean = false, onClick: () -> Unit) {
    val ink = if (danger) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface
    DropdownMenuItem(text = { Text(text, style = MaterialTheme.typography.bodyLarge, color = ink) }, onClick = onClick,
        leadingIcon = { Icon(icon, null, Modifier.size(20.dp), tint = if (danger) ink else MaterialTheme.colorScheme.onSurfaceVariant) })
}

/**
 * A field you choose from; [free] also lets you type something new. [none] is offered as "nothing", and
 * [says] is how a choice is written in the list.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ChoiceField(label: String, value: String, options: List<String>, onChoose: (String) -> Unit, modifier: Modifier = Modifier, none: String? = null, free: Boolean = false, enabled: Boolean = true,
    capital: KeyboardCapitalization = KeyboardCapitalization.None, wrong: String? = null, says: (String) -> String = { it }) {
    var open by remember { mutableStateOf(false) }
    ExposedDropdownMenuBox(open, { if (enabled) open = it }, modifier) {
        Field(value.ifEmpty { if (free) "" else none.orEmpty() }, { onChoose(it); open = true }, Modifier.fillMaxWidth().menuAnchor(if (free) ExposedDropdownMenuAnchorType.PrimaryEditable else ExposedDropdownMenuAnchorType.PrimaryNotEditable, enabled),
            enabled, readOnly = !free, label = { Text(label) }, singleLine = true, isError = wrong != null, supportingText = wrong?.let { { Text(it) } },
            keyboardOptions = KeyboardOptions(capitalization = capital, imeAction = ImeAction.Next),
            trailingIcon = if (options.isEmpty()) null else ({ Icon(Icons.Outlined.ExpandMore, null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant) }))
        // While you type, only what fits it; once it is one of them, all of them again
        val fitting = if (free && value !in options) options.filter { it.contains(value, ignoreCase = true) } else options
        if (fitting.isNotEmpty() || none != null) ExposedDropdownMenu(open, { open = false }, shape = ButtonShape,
            containerColor = MaterialTheme.colorScheme.surfaceContainer, border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)) {
            if (none != null) DropdownMenuItem(text = { Text(none, color = MaterialTheme.colorScheme.onSurfaceVariant) }, onClick = { onChoose(""); open = false })
            fitting.forEach { o -> DropdownMenuItem(text = { Text(says(o)) }, onClick = { onChoose(o); open = false },
                trailingIcon = if (o == value) ({ Icon(Icons.Rounded.Check, "Chosen", Modifier.size(18.dp), tint = MaterialTheme.colorScheme.primary) }) else null) }
        }
    }
}

/** A day, picked in a calendar. [none] is what stands there without one; then it can also be cleared again. */
@Composable
fun DayField(label: String, day: String, onChange: (String) -> Unit, modifier: Modifier = Modifier, none: String? = null, enabled: Boolean = true) {
    var open by remember { mutableStateOf(false) }
    val c = MaterialTheme.colorScheme
    Row(modifier.fillMaxWidth().heightIn(min = 56.dp).clip(ButtonShape).background(if (enabled) c.surfaceVariant else c.surfaceVariant.copy(alpha = 0.6f)).clickable(enabled, role = Role.Button) { open = true }
        .padding(start = 16.dp, end = 14.dp, top = 6.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(label, style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(if (day.isEmpty()) none.orEmpty() else dayText(day), style = MaterialTheme.typography.bodyLarge, color = if (day.isEmpty() || !enabled) c.outline else c.onSurface, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Icon(Icons.Outlined.CalendarMonth, null, Modifier.size(20.dp), tint = c.onSurfaceVariant)
    }
    if (open) DayDialog(day.ifEmpty { null }, onPick = { onChange(it); open = false }, onDismiss = { open = false }, onClear = if (none != null && day.isNotEmpty()) ({ onChange(""); open = false }) else null)
}

/** The calendar. With [onClear] it can also be "no day". */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DayDialog(day: String?, onPick: (String) -> Unit, onDismiss: () -> Unit, onClear: (() -> Unit)? = null) {
    val state = rememberDatePickerState(initialSelectedDateMillis = day?.let { runCatching { LocalDate.parse(it).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli() }.getOrNull() })
    DatePickerDialog(
        onDismissRequest = onDismiss,
        confirmButton = { TextButton({ state.selectedDateMillis?.let { onPick(Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate().toString()) } ?: onDismiss() }) { Text("OK") } },
        dismissButton = { Row { if (onClear != null) TextButton(onClear) { Text("No date") }; TextButton(onDismiss) { Text("Cancel") } } },
    ) { DatePicker(state) }
}

/** A tick with words; the whole line can be tapped. */
@Composable
fun Tick(text: String, on: Boolean, onChange: (Boolean) -> Unit, modifier: Modifier = Modifier) {
    Row(modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).toggleable(on, role = Role.Checkbox, onValueChange = onChange).heightIn(min = 44.dp), verticalAlignment = Alignment.CenterVertically) {
        Checkbox(on, null)
        Text(text, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.padding(start = 10.dp))
    }
}

/** What something is called and what it is, one line of several; hold the value to copy it. [right]: the value stands at the end, for amounts. */
@Composable
fun Fact(label: String, value: String, modifier: Modifier = Modifier, ink: Color? = null, right: Boolean = false) {
    Row(modifier.fillMaxWidth().padding(vertical = 9.dp), verticalAlignment = Alignment.Top) {
        Text(label, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = if (right) Modifier.padding(end = 16.dp) else Modifier.width(104.dp))
        SelectionContainer(Modifier.weight(1f)) {
            Text(value, style = if (right) MaterialTheme.typography.bodyMedium.figures else MaterialTheme.typography.bodyMedium, color = ink ?: MaterialTheme.colorScheme.onSurface,
                textAlign = if (right) TextAlign.End else TextAlign.Start, modifier = Modifier.fillMaxWidth())
        }
    }
}

/** "Delete this?" with a way back; [text] says what happens. */
@Composable
fun AskFirst(title: String, text: String, yes: String, no: String = "Keep", onYes: () -> Unit, onNo: () -> Unit) =
    AlertDialog(onDismissRequest = onNo, title = { Text(title) }, text = { Text(text) },
        confirmButton = { TextButton(onYes, colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error)) { Text(yes) } }, dismissButton = { TextButton(onNo) { Text(no) } })
