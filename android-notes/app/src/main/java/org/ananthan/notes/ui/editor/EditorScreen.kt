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
import androidx.compose.ui.graphics.luminance
import androidx.activity.compose.BackHandler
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
fun EditorScreen(ui: EditorUi, a: EditorActions, state: RichTextState = rememberRichTextState(), dark: Boolean = MaterialTheme.colorScheme.background.luminance() < 0.5f) {
    val changed by rememberUpdatedState(a.onChanged)
    var link by remember { mutableStateOf<LinkDraft?>(null) }
    val linkColor = MaterialTheme.colorScheme.primary
    val focus = remember { FocusRequester() }
    val rich = remember { RichEditorControl() }
    val simple = !ui.loading && ui.editable && !ui.rich

    LaunchedEffect(ui.loading, ui.rich) {
        if (ui.loading || ui.rich) return@LaunchedEffect
        state.config.linkColor = linkColor
        state.config.listIndent = 22
        state.setHtml(ui.html)
        a.onBaseline(state.toHtml())
        if (ui.editable) runCatching { focus.requestFocus() }
        // Typing is turned into HTML after a short pause, not on every key
        snapshotFlow { state.annotatedString }.drop(1).debounce(250).collect { changed(state.toHtml()) }
    }
    // Leaving the screen: hand over the very latest text so nothing typed is lost
    DisposableEffect(simple) { onDispose { if (simple) changed(state.toHtml()) } }
    // The full editor is a web page: ask it for the last keystrokes before going back
    val back = { if (ui.rich && ui.editable) rich.latest { h -> h?.let(changed); a.onBack() } else a.onBack() }
    BackHandler(enabled = ui.rich && ui.editable) { back() }

    val format = if (ui.rich) rich.formatState() else state.formatState()
    val actions = if (ui.rich) rich.formatActions { url, text, selected -> link = LinkDraft(url, text, url.isNotEmpty(), !selected && url.isEmpty()) }
        else state.formatActions { link = state.linkDraft() }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            TopAppBar(
                navigationIcon = { IconButton(onClick = back) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Done") } },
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
                ui.rich -> {
                    RichEditor(ui.html, dark, rich, a.onBaseline, a.onChanged, Modifier.weight(1f))
                    FormatBar(format, actions)
                }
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
                    FormatBar(format, actions)
                }
            }
        }
    }
    link?.let { d ->
        LinkDialog(d, onDismiss = { link = null },
            onSave = { url, text ->
                if (ui.rich) rich.link(url, text)
                else when {
                    d.editing -> state.updateLink(url)
                    !d.needsText -> state.addLinkToSelection(url)
                    else -> state.addLink(text, url)
                }
                link = null
            },
            onRemove = { if (ui.rich) rich.unlink() else state.removeLink(); link = null })
    }
}

/** What the toolbar shows as on. */
data class FormatState(val bold: Boolean = false, val italic: Boolean = false, val underline: Boolean = false, val strike: Boolean = false,
                       val heading: String = "", val bullets: Boolean = false, val numbers: Boolean = false, val link: Boolean = false)

class FormatActions(val bold: () -> Unit, val italic: () -> Unit, val underline: () -> Unit, val strike: () -> Unit,
                    val heading: (String) -> Unit, val bullets: () -> Unit, val numbers: () -> Unit, val link: () -> Unit)

private fun RichTextState.formatState(): FormatState {
    val span = currentSpanStyle
    return FormatState(span.fontWeight == FontWeight.Bold, span.fontStyle == FontStyle.Italic,
        span.textDecoration?.contains(TextDecoration.Underline) == true, span.textDecoration?.contains(TextDecoration.LineThrough) == true,
        when (currentHeadingStyle) { HeadingStyle.H1 -> "h1"; HeadingStyle.H2 -> "h2"; else -> "" }, isUnorderedList, isOrderedList, isLink)
}

private fun RichTextState.formatActions(onLink: () -> Unit) = FormatActions(
    { toggleSpanStyle(SpanStyle(fontWeight = FontWeight.Bold)) }, { toggleSpanStyle(SpanStyle(fontStyle = FontStyle.Italic)) },
    { toggleSpanStyle(SpanStyle(textDecoration = TextDecoration.Underline)) }, { toggleSpanStyle(SpanStyle(textDecoration = TextDecoration.LineThrough)) },
    { h -> val want = if (h == "h1") HeadingStyle.H1 else HeadingStyle.H2; setHeadingStyle(if (currentHeadingStyle == want) HeadingStyle.Normal else want) },
    { toggleUnorderedList() }, { toggleOrderedList() }, onLink)

private fun RichTextState.linkDraft(): LinkDraft {
    val sel = selection
    return if (isLink) LinkDraft(selectedLinkUrl.orEmpty(), selectedLinkText.orEmpty(), editing = true, needsText = false)
    else LinkDraft("", if (sel.collapsed) "" else annotatedString.text.substring(sel.min, sel.max), editing = false, needsText = sel.collapsed)
}

private fun RichEditorControl.formatState() = selection.let { s ->
    FormatState(s.bold, s.italic, s.underline, s.strike, s.heading, s.list == "ul", s.list == "ol", s.link)
}

private fun RichEditorControl.formatActions(onLink: (String, String, Boolean) -> Unit) = FormatActions(
    ::bold, ::italic, ::underline, ::strike, { heading(it) }, ::bullets, ::numbers, { linkInfo(onLink) })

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
fun FormatBar(f: FormatState, a: FormatActions) {
    Surface(color = MaterialTheme.colorScheme.surfaceContainerLow, modifier = Modifier.fillMaxWidth()) {
        Column {
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.5f))
            Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).navigationBarsPadding().padding(horizontal = 4.dp, vertical = 4.dp),
                horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Toggle(f.bold, "Bold", a.bold) { Icon(Icons.Outlined.FormatBold, null) }
                Toggle(f.italic, "Italic", a.italic) { Icon(Icons.Outlined.FormatItalic, null) }
                Toggle(f.underline, "Underline", a.underline) { Icon(Icons.Outlined.FormatUnderlined, null) }
                Toggle(f.strike, "Strikethrough", a.strike) { Icon(Icons.Outlined.FormatStrikethrough, null) }
                Bar()
                Toggle(f.heading == "h1", "Large heading", { a.heading("h1") }) { Text("H1", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold) }
                Toggle(f.heading == "h2", "Small heading", { a.heading("h2") }) { Text("H2", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold) }
                Bar()
                Toggle(f.bullets, "Bulleted list", a.bullets) { Icon(Icons.AutoMirrored.Outlined.FormatListBulleted, null) }
                Toggle(f.numbers, "Numbered list", a.numbers) { Icon(Icons.Outlined.FormatListNumbered, null) }
                Toggle(f.link, "Link", a.link) { Icon(Icons.Outlined.Link, null) }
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

/** The link being added or changed: [needsText] when nothing is selected, so the words to show are asked for. */
data class LinkDraft(val url: String, val text: String, val editing: Boolean, val needsText: Boolean)

@Composable
private fun LinkDialog(d: LinkDraft, onDismiss: () -> Unit, onSave: (url: String, text: String) -> Unit, onRemove: () -> Unit) {
    var text by remember { mutableStateOf(d.text) }
    var url by remember { mutableStateOf(d.url) }
    val clean = cleanLink(url)
    AlertDialog(onDismissRequest = onDismiss,
        title = { Text(if (d.editing) "Edit link" else "Add link") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (d.needsText) OutlinedTextField(text, { text = it }, label = { Text("Text") }, singleLine = true)
                OutlinedTextField(url, { url = it }, label = { Text("Web address") }, singleLine = true, isError = url.isNotBlank() && clean == null,
                    supportingText = { if (url.isNotBlank() && clean == null) Text("Use a web address or email") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri))
                if (d.editing) OutlinedButton(onClick = onRemove) { Text("Remove link") }
            }
        },
        confirmButton = {
            TextButton(enabled = clean != null && (!d.needsText || text.isNotBlank()), onClick = { onSave(clean!!, text.trim()) }) { Text("Save") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } })
}

@Composable
private fun ReadOnly(onOpenWebsite: () -> Unit) {
    Column(Modifier.fillMaxSize().padding(28.dp), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
        Text("This tab isn't on your phone", style = MaterialTheme.typography.titleMedium)
        Text("Go back and open the page while online, or edit it on the website.",
            style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 6.dp, bottom = 16.dp))
        OutlinedButton(onClick = onOpenWebsite, shape = RoundedCornerShape(50)) { Text("Open on website") }
    }
}
