package org.ananthan.notes.html

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class RichEditHtmlTest {
    private val rich = """<p class="lex-p" dir="ltr"><span style="color: rgb(220, 38, 38); white-space: pre-wrap;">Red</span></p>""" +
        """<table><tbody><tr><td style="background-color: rgb(254, 243, 199);" colspan="2">cell</td></tr></tbody></table>""" +
        """<img src="data:image/png;base64,iVBOR" data-lexical-drawing="true" width="300">""" +
        """<ul class="lex-checklist"><li role="checkbox" tabindex="-1" aria-checked="true" value="1" class="lex-check lex-check-on">Done</li></ul>"""

    @Test fun everythingTheWebsiteMadeIsKeptForEditing() =
        assertEquals(rich, RichEditHtml.forEditing(rich))

    @Test fun scriptsHandlersAndScriptLinksAreRemoved() {
        val out = RichEditHtml.forEditing("""<p onclick="x()">a<script>bad()</script></p><a href="javascript:bad()">b</a><iframe src="https://e.test"></iframe><img src="x" onerror="bad()">""")
        assertFalse(out.contains("script", ignoreCase = true) && out.contains("bad"))
        assertFalse(out.contains("onclick") || out.contains("onerror") || out.contains("iframe"))
        assertTrue(out.contains("<p>a</p>"))
    }

    @Test fun savingDropsWhatTheEditorAddedAndKeepsTheRest() {
        val edited = """<p contenteditable="false">Hi<br></p><div>new line</div>""" + rich
        assertEquals("<p>Hi<br></p><p>new line</p>$rich", RichEditHtml.forSaving(edited))
    }

    @Test fun anEmptyNoteSavesEmpty() = assertEquals("", RichEditHtml.forSaving("<p><br></p>"))

    @Test fun pageHasTheEditableNoteAndTheScript() {
        val page = RichEditHtml.page("<p>x</p>", dark = false, script = "/*editor*/")
        assertTrue(page.contains("""<div id="note" contenteditable="true"><p>x</p></div>"""))
        assertTrue(page.contains("/*editor*/"))
    }
}
