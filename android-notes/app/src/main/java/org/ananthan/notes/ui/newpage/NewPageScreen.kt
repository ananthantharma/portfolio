package org.ananthan.notes.ui.newpage

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import org.ananthan.notes.data.NotebookEntity
import org.ananthan.notes.ui.common.Field
import org.ananthan.notes.ui.common.Frame
import org.ananthan.notes.ui.common.FrameTop
import org.ananthan.notes.ui.common.MainButton
import org.ananthan.notes.ui.common.Say
import org.ananthan.notes.ui.common.SectionLabel
import org.ananthan.notes.ui.common.Tile
import org.ananthan.notes.ui.common.iconFor
import org.ananthan.notes.ui.common.parseHexColor

/**
 * Name a new page. Opened from a section or notebook it goes there; as a quick note
 * ([notebooks] given) you pick the notebook first.
 */
@Composable
fun NewPageScreen(initialTitle: String, notebooks: List<NotebookEntity>?, onCreate: (title: String, notebookId: String?) -> Unit, onBack: () -> Unit) {
    var title by rememberSaveable { mutableStateOf(initialTitle) }
    var notebook by rememberSaveable { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { if (notebooks == null) runCatching { focus.requestFocus() } }
    val ready = !busy && (notebooks == null || notebook != null)
    val go = { if (ready) { busy = true; onCreate(title, notebook) } }
    Frame(top = { FrameTop(if (notebooks == null) "New page" else "Quick note", onBack = onBack) }) { bottom ->
        Column(Modifier.fillMaxSize()) {
            Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(top = 16.dp, bottom = 12.dp)) {
                Field(title, { if (it.length <= 100) title = it }, Modifier.fillMaxWidth().padding(horizontal = 16.dp).focusRequester(focus), label = { Text("Title") }, singleLine = true,
                    supportingText = if (title.length > 80) ({ Text("${title.length} of 100 letters") }) else null,
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Done), keyboardActions = KeyboardActions(onDone = { go() }))
                if (notebooks != null) {
                    SectionLabel("Where should it go?")
                    if (notebooks.isEmpty()) Text("Your notebooks show here once the app has synced with the website.", style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(horizontal = 16.dp))
                    notebooks.forEach { n -> Choice(n, notebook == n.id) { notebook = n.id } }
                }
            }
            Column(Modifier.padding(start = 16.dp, end = 16.dp, bottom = bottom + 12.dp)) {
                MainButton(go, Modifier.fillMaxWidth(), enabled = ready) { Say("Create and start writing") }
                Text("Saved on your phone, and sent to the website when you're online.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 8.dp))
            }
        }
    }
}

@Composable
private fun Choice(n: NotebookEntity, on: Boolean, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp).clip(RoundedCornerShape(11.dp)).background(if (on) c.primaryContainer else Color.Transparent)
        .selectable(on, role = Role.RadioButton, onClick = onClick).heightIn(min = 46.dp).padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Tile(n.name, color = parseHexColor(n.color), icon = iconFor(n.icon))
        Text(n.name, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f).padding(horizontal = 12.dp))
        if (on) Icon(Icons.Rounded.Check, null, Modifier.size(20.dp), tint = c.onPrimaryContainer)
    }
}
