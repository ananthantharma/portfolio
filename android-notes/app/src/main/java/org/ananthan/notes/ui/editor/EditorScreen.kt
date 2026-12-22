package org.ananthan.notes.ui.editor

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.FormatListBulleted
import androidx.compose.material.icons.outlined.CloudDone
import androidx.compose.material.icons.outlined.FormatBold
import androidx.compose.material.icons.outlined.FormatItalic
import androidx.compose.material.icons.outlined.FormatListNumbered
import androidx.compose.material.icons.outlined.FormatStrikethrough
import androidx.compose.material.icons.outlined.FormatUnderlined
import androidx.compose.material.icons.outlined.Link
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconToggleButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.mohamedrejeb.richeditor.model.HeadingStyle
import com.mohamedrejeb.richeditor.model.RichTextState
import com.mohamedrejeb.richeditor.model.rememberRichTextState
import com.mohamedrejeb.richeditor.ui.BasicRichTextEditor
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.drop

class EditorActions(
    val onBaseline: (String) -> Unit,
    val onChanged: (String) -> Unit,
    val onBack: () -> Unit,
    val onOpenWebsite: () -> Unit,
)

@OptIn(ExperimentalMaterial3Api::class, FlowPreview::class)
@Composable
fun EditorScreen(ui: EditorUi, a: EditorActions, state: RichTextState = rememberRichTextState()) {
    val changed by rememberUpdatedState(a.onChanged)
    var linking by remember { mutableStateOf(false) }
    val linkColor = MaterialTheme.colorScheme.primary
    val focus = remember { FocusRequester() }

    LaunchedEffect(ui.loading) {
        if (ui.loading) return@LaunchedEffect
        state.config.linkColor = linkColor
        state.config.listIndent = 22
        state.setHtml(ui.html)
        a.onBaseline(state.toHtml())
        if (ui.editable) runCatching { focus.requestFocus() }
        // Typing is turned into HTML after a short pause, not on every key
        snapshotFlow { state.annotatedString }.drop(1).debounce(250).collect { changed(state.toHtml()) }
    }
    // Leaving the screen: hand over the very latest text so nothing typed is lost
    DisposableEffect(Unit) { onDispose { if (!ui.loading && ui.editable) changed(state.toHtml()) } }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            TopAppBar(
                navigationIcon = { IconButton(onClick = a.onBack) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Done") } },
                title = {
                    Column {
                        Text(ui.pageTitle, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        if (ui.tabTitle.isNotBlank() && ui.tabTitle != ui.pageTitle) Text(ui.tabTitle, style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
                    }
                },
                actions = { if (ui.editable) SaveLabel(ui.save) },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.background),
            )
        },
    ) { pad ->
        Column(Modifier.padding(pad).fillMaxSize().imePadding()) {
            when {
                ui.loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                !ui.editable -> ReadOnly(a.onOpenWebsite)
                else -> {
                    Box(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState())) {
                        BasicRichTextEditor(
                            state = state,
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 12.dp).focusRequester(focus),
                            textStyle = MaterialTheme.typography.bodyLarge.copy(color = MaterialTheme.colorScheme.onSurface),
                            cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                        )
                    }
                    FormatBar(state) { linking = true }
                }
            }
        }
    }
    if (linking) LinkDialog(state) { linking = false }
}

@Composable
private fun SaveLabel(s: SaveState) {
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(end = 14.dp)) {
        when (s) {
            SaveState.Saved -> {
                Icon(Icons.Outlined.CloudDone, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                Text(" Saved", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            SaveState.Saving -> Text("Saving…", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            SaveState.Unsaved -> Text("Editing", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

/** Formatting the website keeps: bold, italic, underline, strikethrough, two heading sizes, lists and links. */
@Composable
fun FormatBar(state: RichTextState, onLink: () -> Unit) {
    val span = state.currentSpanStyle
    val heading = state.currentHeadingStyle
    Surface(color = MaterialTheme.colorScheme.surfaceContainerLow, modifier = Modifier.fillMaxWidth()) {
        Column {
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.5f))
            Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).navigationBarsPadding().padding(horizontal = 4.dp, vertical = 4.dp),
                horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Toggle(span.fontWeight == FontWeight.Bold, "Bold", { state.toggleSpanStyle(SpanStyle(fontWeight = FontWeight.Bold)) }) { Icon(Icons.Outlined.FormatBold, null) }
                Toggle(span.fontStyle == FontStyle.Italic, "Italic", { state.toggleSpanStyle(SpanStyle(fontStyle = FontStyle.Italic)) }) { Icon(Icons.Outlined.FormatItalic, null) }
                Toggle(span.textDecoration?.contains(TextDecoration.Underline) == true, "Underline", { state.toggleSpanStyle(SpanStyle(textDecoration = TextDecoration.Underline)) }) { Icon(Icons.Outlined.FormatUnderlined, null) }
                Toggle(span.textDecoration?.contains(TextDecoration.LineThrough) == true, "Strikethrough", { state.toggleSpanStyle(SpanStyle(textDecoration = TextDecoration.LineThrough)) }) { Icon(Icons.Outlined.FormatStrikethrough, null) }
                Bar()
                Toggle(heading == HeadingStyle.H1, "Large heading", { state.setHeadingStyle(if (heading == HeadingStyle.H1) HeadingStyle.Normal else HeadingStyle.H1) }) { Text("H1", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold) }
                Toggle(heading == HeadingStyle.H2, "Small heading", { state.setHeadingStyle(if (heading == HeadingStyle.H2) HeadingStyle.Normal else HeadingStyle.H2) }) { Text("H2", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold) }
                Bar()
                Toggle(state.isUnorderedList, "Bulleted list", { state.toggleUnorderedList() }) { Icon(Icons.AutoMirrored.Outlined.FormatListBulleted, null) }
                Toggle(state.isOrderedList, "Numbered list", { state.toggleOrderedList() }) { Icon(Icons.Outlined.FormatListNumbered, null) }
                Toggle(state.isLink, "Link", onLink) { Icon(Icons.Outlined.Link, null) }
            }
        }
    }
}

@Composable
private fun Bar() = Box(Modifier.padding(horizontal = 3.dp).size(1.dp, 22.dp).background(MaterialTheme.colorScheme.outlineVariant))

@Composable
private fun Toggle(on: Boolean, label: String, onClick: () -> Unit, icon: @Composable () -> Unit) {
    IconToggleButton(checked = on, onCheckedChange = { onClick() },
        colors = IconButtonDefaults.iconToggleButtonColors(checkedContainerColor = MaterialTheme.colorScheme.secondaryContainer,
            checkedContentColor = MaterialTheme.colorScheme.onSecondaryContainer, contentColor = MaterialTheme.colorScheme.onSurfaceVariant),
        modifier = Modifier.size(38.dp, 44.dp).semantics { contentDescription = label }) { icon() }
}

/** Only web and email links: anything else would stop the website accepting the note. */
internal fun cleanLink(raw: String): String? {
    val t = raw.trim()
    if (t.isEmpty() || t.any { it.isWhitespace() }) return null
    if (Regex("^(https?:|mailto:)", RegexOption.IGNORE_CASE).containsMatchIn(t)) return t
    if (t.contains(':')) return null
    return if (t.contains('@') && !t.contains('/')) "mailto:$t" else "https://$t"
}

@Composable
private fun LinkDialog(state: RichTextState, onDone: () -> Unit) {
    val editing = state.isLink
    val selected = state.selection
    var text by remember { mutableStateOf(if (editing) state.selectedLinkText.orEmpty() else if (selected.collapsed) "" else state.annotatedString.text.substring(selected.min, selected.max)) }
    var url by remember { mutableStateOf(if (editing) state.selectedLinkUrl.orEmpty() else "") }
    val clean = cleanLink(url)
    AlertDialog(onDismissRequest = onDone,
        title = { Text(if (editing) "Edit link" else "Add link") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (!editing && selected.collapsed) OutlinedTextField(text, { text = it }, label = { Text("Text") }, singleLine = true)
                OutlinedTextField(url, { url = it }, label = { Text("Web address") }, singleLine = true, isError = url.isNotBlank() && clean == null,
                    supportingText = { if (url.isNotBlank() && clean == null) Text("Use a web address or email") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri))
                if (editing) OutlinedButton(onClick = { state.removeLink(); onDone() }) { Text("Remove link") }
            }
        },
        confirmButton = {
            TextButton(enabled = clean != null && (editing || !selected.collapsed || text.isNotBlank()), onClick = {
                when {
                    editing -> state.updateLink(clean!!)
                    !selected.collapsed -> state.addLinkToSelection(clean!!)
                    else -> state.addLink(text.trim(), clean!!)
                }
                onDone()
            }) { Text("Save") }
        },
        dismissButton = { TextButton(onClick = onDone) { Text("Cancel") } })
}

@Composable
private fun ReadOnly(onOpenWebsite: () -> Unit) {
    Column(Modifier.fillMaxSize().padding(28.dp), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
        Text("Edit this tab on the website", style = MaterialTheme.typography.titleMedium)
        Text("It has tables, pictures or coloured text, which the phone can't edit without losing them.",
            style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 6.dp, bottom = 16.dp))
        OutlinedButton(onClick = onOpenWebsite, shape = RoundedCornerShape(50)) { Text("Open on website") }
    }
}
