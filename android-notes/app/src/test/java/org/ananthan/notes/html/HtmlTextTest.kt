package org.ananthan.notes.html

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class HtmlTextTest {
    @Test
    fun blocksBecomeLinesAndEntitiesAreDecoded() {
        assertEquals("a\nb&c", HtmlText.plain("<p>a</p><p>b&amp;c</p>"))
    }

    @Test
    fun listItemsAndHeadingsAreSeparateLines() {
        assertEquals("Project kickoff\nAgenda\nDetails\nBody text.", HtmlText.plain(fixture("headings")))
        assertEquals("Apples\nPears\nFirst\nSecond", HtmlText.plain(fixture("lists")))
    }

    @Test
    fun emptyAndBlankLinesCollapse() {
        assertEquals("Above\nBelow", HtmlText.plain(fixture("emptyline")))
        assertEquals("", HtmlText.plain(""))
    }

    @Test
    fun picturesContributeNoText() {
        assertTrue(!HtmlText.plain(fixture("image")).contains("base64"))
    }
}
