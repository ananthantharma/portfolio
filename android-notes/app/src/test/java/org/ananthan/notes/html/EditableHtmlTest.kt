package org.ananthan.notes.html

import com.mohamedrejeb.richeditor.model.RichTextState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class EditableHtmlTest {
    private val editable = listOf("plain", "formats", "headings", "lists", "link", "emptyline")
    private val readOnly = listOf("table", "colortext", "highlight", "image", "drawing", "jslink", "mark", "quote", "inlinecode")

    @Test
    fun simpleNotesAreEditable() {
        editable.forEach { assertTrue("$it should be editable", EditableHtml.isPhoneEditable(fixture(it))) }
    }

    @Test
    fun emptyTabIsEditable() {
        assertTrue(EditableHtml.isPhoneEditable(""))
        assertTrue(EditableHtml.isPhoneEditable("   "))
    }

    @Test
    fun richNotesAreReadOnly() {
        readOnly.forEach { assertFalse("$it should be read-only", EditableHtml.isPhoneEditable(fixture(it))) }
    }

    @Test
    fun anyColourOrUnknownTagIsReadOnly() {
        assertFalse(EditableHtml.isPhoneEditable("""<p><span style="color: red">x</span></p>"""))
        assertFalse(EditableHtml.isPhoneEditable("""<p><span style="font-size: 20px; white-space: pre-wrap;">x</span></p>"""))
        assertFalse(EditableHtml.isPhoneEditable("""<p><font>x</font></p>"""))
        assertFalse(EditableHtml.isPhoneEditable("""<p onclick="x()">x</p>"""))
    }

    @Test
    fun allowListedFixturesRoundTrip() {
        editable.forEach { name ->
            val original = fixture(name)
            val state = RichTextState().apply { setHtml(original) }
            assertEquals("round trip of $name", structure(original), structure(state.toHtml()))
        }
    }

    @Test
    fun savedHtmlDropsEditorOnlyLinkTarget() {
        val saved = EditableHtml.forSaving("""<p>See <a href="https://example.com/page" target="_blank">the spec</a></p>""")
        assertEquals("""<p>See <a href="https://example.com/page">the spec</a></p>""", saved)
    }

    @Test
    fun savingRichEditorOutputMatchesWebsiteShape() {
        val saved = EditableHtml.forSaving(RichTextState().apply { setHtml(fixture("link")) }.toHtml())
        assertFalse(saved.contains("target="))
        assertEquals(structure(fixture("link")), structure(saved))
    }
}
