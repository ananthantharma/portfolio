package org.ananthan.notes.ui

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import org.ananthan.notes.html.DisplayHtml
import org.ananthan.notes.ui.page.fontFor
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class ReaderFontTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()

    /** A note asks for its font by an address that doesn't exist on the website: the app has to answer it. */
    @Test fun noteGetsTheFontThatShipsWithTheApp() {
        val html = DisplayHtml.page("<p>Agenda</p>", dark = false)
        assertTrue(html.contains("url(\"${DisplayHtml.FONT_URL}\")"))
        val answer = fontFor(app, DisplayHtml.FONT_URL)!!
        val file = answer.data.readBytes()
        assertArrayEquals("a TrueType file", byteArrayOf(0, 1, 0, 0), file.copyOf(4))
        assertTrue("${file.size} bytes", file.size > 50_000)
        assertEquals("the page may use it", "*", answer.responseHeaders["Access-Control-Allow-Origin"])
    }

    @Test fun everythingElseIsLeftAlone() = assertNull(fontFor(app, "https://www.ananthan.org/api/files/1"))
}
