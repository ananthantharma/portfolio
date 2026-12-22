package org.ananthan.notes.shots

import com.mohamedrejeb.richeditor.model.rememberRichTextState
import org.ananthan.notes.data.NotebookEntity
import org.ananthan.notes.ui.editor.EditorActions
import org.ananthan.notes.ui.editor.EditorScreen
import org.ananthan.notes.ui.editor.EditorUi
import org.ananthan.notes.ui.editor.SaveState
import org.ananthan.notes.ui.newpage.NewPageScreen
import org.junit.Test

class EditorShots : ScreenShots() {
    private val html = "<h1>Weekly sync</h1><p>Talked with <b>Sarah</b> about the <i>revised SOW</i>.</p>" +
        "<ul><li>Pricing matches the quote</li><li>Start date moves to <u>January 12</u></li></ul>" +
        "<h2>Next steps</h2><ol><li>Send the signed copy</li><li>Book the kickoff</li></ol>" +
        "<p>Notes from <a href=\"https://www.ananthan.org\">the website</a>.</p>"
    private val a = EditorActions({}, {}, {}, {})

    @Test fun editor() = shot("editor") { EditorScreen(EditorUi(false, "Weekly sync with the vendor team", "Notes", html, true, save = SaveState.Saved), a, rememberRichTextState()) }
    @Test fun editorDark() = shot("editor-dark", dark = true) { EditorScreen(EditorUi(false, "Weekly sync with the vendor team", "Notes", html, true, save = SaveState.Unsaved), a, rememberRichTextState()) }
    @Test fun editorReadOnly() = shot("editor-readonly") { EditorScreen(EditorUi(false, "Budget 2027", "Budget", "", false), a) }
    /** The full editor is a web page: write it out so a browser can render it for checking. */
    @Test fun richEditorPage() {
        val dir = System.getProperty("shots"); org.junit.Assume.assumeTrue(!dir.isNullOrEmpty())
        val note = "<h1>Vendor review</h1><p dir=\"ltr\"><span style=\"color: rgb(220, 38, 38); white-space: pre-wrap;\">Renewal due 15 Jan</span> — <b>decide by Friday</b>.</p>" +
            "<table><tbody><tr><th><p>Vendor</p></th><th><p>Cost</p></th></tr><tr><td style=\"background-color: rgb(254, 243, 199);\"><p>Acme</p></td><td><p>${'$'}42k</p></td></tr>" +
            "<tr><td><p>Globex</p></td><td><p>${'$'}38k</p></td></tr></tbody></table>" +
            "<ul class=\"lex-checklist\"><li role=\"checkbox\" aria-checked=\"true\" value=\"1\" class=\"lex-check lex-check-on\">Ask for references</li>" +
            "<li role=\"checkbox\" aria-checked=\"false\" value=\"2\" class=\"lex-check\">Compare SLAs</li></ul><p>Notes from the call.</p>"
        val script = java.io.File("src/main/assets/rich-editor.js").readText()
        java.io.File(dir!!, "rich-editor.html").writeText(org.ananthan.notes.html.RichEditHtml.page(note, false, script))
        java.io.File(dir, "rich-editor-dark.html").writeText(org.ananthan.notes.html.RichEditHtml.page(note, true, script))
    }

    @Test fun quickNote() = shot("quick-note") {
        NewPageScreen("Quick note – 22 Dec 2026, 14:30", listOf(NotebookEntity("N1", "Work"), NotebookEntity("N2", "Vendors"), NotebookEntity("N3", "Personal"), NotebookEntity("N4", "Ideas")), { _, _ -> }, {})
    }
}
