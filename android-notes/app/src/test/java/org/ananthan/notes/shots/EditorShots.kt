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

    @Test fun editor() = shot("editor") { EditorScreen(EditorUi(false, "Weekly sync with the vendor team", "Notes", html, true, SaveState.Saved), a, rememberRichTextState()) }
    @Test fun editorDark() = shot("editor-dark", dark = true) { EditorScreen(EditorUi(false, "Weekly sync with the vendor team", "Notes", html, true, SaveState.Unsaved), a, rememberRichTextState()) }
    @Test fun editorReadOnly() = shot("editor-readonly") { EditorScreen(EditorUi(false, "Budget 2027", "Budget", "", false), a) }
    @Test fun quickNote() = shot("quick-note") {
        NewPageScreen("Quick note – 22 Dec 2026, 14:30", listOf(NotebookEntity("N1", "Work"), NotebookEntity("N2", "Vendors"), NotebookEntity("N3", "Personal"), NotebookEntity("N4", "Ideas")), { _, _ -> }, {})
    }
}
