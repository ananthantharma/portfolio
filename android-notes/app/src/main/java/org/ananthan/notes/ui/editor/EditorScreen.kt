package org.ananthan.notes.ui.editor

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.FormatListBulleted
import androidx.compose.material.icons.outlined.CloudDone
import androidx.compose.material.icons.outlined.FormatBold
import androidx.compose.material.icons.outlined.FormatItalic
import androidx.compose.material.icons.outlined.FormatListNumbered
import androidx.compose.material.icons.outlined.FormatStrikethrough
import androidx.compose.material.icons.outlined.FormatUnderlined
import androidx.compose.material.icons.outlined.Link
import androidx.compose.material.icons.outlined.LinkOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import com.mohamedrejeb.richeditor.model.HeadingStyle
import com.mohamedrejeb.richeditor.model.RichTextState
import com.mohamedrejeb.richeditor.model.rememberRichTextState
import com.mohamedrejeb.richeditor.ui.BasicRichTextEditor
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.drop
import org.ananthan.notes.ui.common.Field
import org.ananthan.notes.ui.common.Frame
import org.ananthan.notes.ui.common.FrameTop
import org.ananthan.notes.ui.common.Line
import org.ananthan.notes.ui.common.LineButton
import org.ananthan.notes.ui.common.Say
import org.ananthan.notes.ui.common.SoftButton
import org.ananthan.notes.ui.theme.isDark
import org.ananthan.notes.ui.theme.tones

class EditorActions(
    val onBaseline: (String) -> Unit,
    val onChanged: (String) -> Unit,
    val onBack: () -> Unit,
    val onOpenWebsite: () -> Unit,
)

@OptIn(FlowPreview::class)
@Composable
fun EditorScreen(ui: EditorUi, a: EditorActions, state: RichTextState = rememberRichTextState(), dark: Boolean = MaterialTheme.isDark, zoom: Int = 100) {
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

    val style = MaterialTheme.typography.bodyLarge.let { it.copy(color = MaterialTheme.colorScheme.onSurface, fontSize = it.fontSize * zoom / 100f, lineHeight = it.lineHeight * zoom / 100f) }
    Frame(top = {
        FrameTop(ui.pageTitle, line = AnnotatedString(ui.tabTitle.takeIf { it != ui.pageTitle }.orEmpty()), onBack = back) { if (ui.editable) SaveLabel(ui.save) }
    }) {
        Column(Modifier.fillMaxSize()) {
            when {
                ui.loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(Modifier.size(28.dp), strokeWidth = 2.5.dp) }
                !ui.editable -> ReadOnly(a.onOpenWebsite)
                ui.rich -> {
                    RichEditor(ui.html, dark, rich, a.onBaseline, a.onChanged, Modifier.weight(1f), zoom)
                    FormatBar(format, actions)
                }
                else -> {
                    Box(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState())) {
                        BasicRichTextEditor(
                            state = state,
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 14.dp).focusRequester(focus),
                            textStyle = style,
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

/** Whether what you typed is safe yet. */
@Composable
private fun SaveLabel(s: SaveState) {
    val c = MaterialTheme.colorScheme
    Row(Modifier.padding(end = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        if (s == SaveState.Saved) Icon(Icons.Outlined.CloudDone, null, Modifier.padding(end = 5.dp).size(16.dp), tint = c.primary)
        Text(when (s) { SaveState.Saved -> "Saved"; SaveState.Saving -> "Saving…"; SaveState.Unsaved -> "Editing" }, style = MaterialTheme.typography.labelMedium, color = c.onSurfaceVariant)
    }
}

/** Formatting the website keeps: bold, italic, underline, strikethrough, two heading sizes, lists and links. */
@Composable
fun FormatBar(f: FormatState, a: FormatActions) {
    Column(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface)) {
        Line()
        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).navigationBarsPadding().padding(horizontal = 6.dp, vertical = 5.dp),
            horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Toggle(f.bold, "Bold", a.bold, Icons.Outlined.FormatBold)
            Toggle(f.italic, "Italic", a.italic, Icons.Outlined.FormatItalic)
            Toggle(f.underline, "Underline", a.underline, Icons.Outlined.FormatUnderlined)
            Toggle(f.strike, "Strikethrough", a.strike, Icons.Outlined.FormatStrikethrough)
            Bar()
            Toggle(f.heading == "h1", "Large heading", { a.heading("h1") }, word = "H1")
            Toggle(f.heading == "h2", "Small heading", { a.heading("h2") }, word = "H2")
            Bar()
            Toggle(f.bullets, "Bulleted list", a.bullets, Icons.AutoMirrored.Outlined.FormatListBulleted)
            Toggle(f.numbers, "Numbered list", a.numbers, Icons.Outlined.FormatListNumbered)
            Toggle(f.link, "Link", a.link, Icons.Outlined.Link)
        }
    }
}

@Composable
private fun Bar() = Box(Modifier.padding(horizontal = 3.dp).size(1.dp, 20.dp).background(MaterialTheme.tones.edge))

@Composable
private fun Toggle(on: Boolean, label: String, onClick: () -> Unit, icon: ImageVector? = null, word: String? = null) {
    val c = MaterialTheme.colorScheme
    Surface(on, onClick, Modifier.size(38.dp, 42.dp).semantics { contentDescription = label }, shape = RoundedCornerShape(10.dp),
        color = if (on) c.primaryContainer else Color.Transparent, contentColor = if (on) c.onPrimaryContainer else c.onSurfaceVariant) {
        Box(contentAlignment = Alignment.Center) {
            if (icon != null) Icon(icon, null, Modifier.size(21.dp)) else Text(word.orEmpty(), style = MaterialTheme.typography.titleSmall, modifier = Modifier.clearAndSetSemantics {})
        }
    }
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
                if (d.needsText) Field(text, { text = it }, label = { Text("Text") }, singleLine = true)
                Field(url, { url = it }, label = { Text("Web address") }, singleLine = true, isError = url.isNotBlank() && clean == null,
                    supportingText = if (url.isNotBlank() && clean == null) ({ Text("Use a web address or email") }) else null,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri))
                if (d.editing) LineButton(onRemove, danger = true) { Say("Remove link", Icons.Outlined.LinkOff) }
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
        Text("This tab isn't on your phone", style = MaterialTheme.typography.titleLarge)
        Text("Go back and open the page while online, or edit it on the website.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center, modifier = Modifier.padding(top = 6.dp, bottom = 16.dp))
        SoftButton(onOpenWebsite) { Say("Open on website") }
    }
}
