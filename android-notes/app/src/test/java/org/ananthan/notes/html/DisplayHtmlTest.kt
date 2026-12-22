package org.ananthan.notes.html

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DisplayHtmlTest {
    @Test
    fun scriptsAndHandlersAreRemoved() {
        val page = DisplayHtml.page("<script>x()</script><p onclick='y()'>t</p>", dark = false)
        assertFalse(page.contains("<script>x"))
        assertFalse(page.contains("onclick"))
        assertTrue(page.contains("<p>t</p>"))
    }

    @Test
    fun javascriptLinksAreRemoved() {
        assertFalse(DisplayHtml.page(fixture("jslink"), dark = false).contains("javascript:"))
    }

    @Test
    fun tablesColoursAndPicturesAreKept() {
        val table = DisplayHtml.page(fixture("table"), dark = false)
        assertTrue(table.contains("<table") && table.contains("<th"))
        assertTrue(DisplayHtml.page(fixture("colortext"), dark = false).contains("color: rgb(220, 38, 38)"))
        assertTrue(DisplayHtml.page(fixture("image"), dark = false).contains("src=\"data:image/png;base64,"))
    }

    @Test
    fun darkModeSetsDarkPageColours() {
        assertTrue(DisplayHtml.page("<p>x</p>", dark = true).contains("color-scheme: dark"))
        assertTrue(DisplayHtml.page("<p>x</p>", dark = false).contains("color-scheme: light"))
    }

    @Test
    fun textSizeIsApplied() {
        assertTrue(DisplayHtml.page("<p>x</p>", dark = false, textZoomPercent = 120).contains("font-size: 120%"))
    }
}
