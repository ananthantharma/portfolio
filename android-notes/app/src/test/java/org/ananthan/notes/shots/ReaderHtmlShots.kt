package org.ananthan.notes.shots

import org.ananthan.notes.html.DisplayHtml
import org.junit.Test
import java.io.File

/** Writes the reader's HTML for a sample note, for a browser check. Runs only with -Pshots=<dir>. */
class ReaderHtmlShots {
    @Test fun readerHtml() {
        val dir = System.getProperty("shots") ?: return
        val sample = File(dir, "../reader/sample.html").takeIf { it.isFile }?.readText() ?: return
        File(dir, "../reader/light.html").writeText(DisplayHtml.page(sample, dark = false))
        File(dir, "../reader/dark.html").writeText(DisplayHtml.page(sample, dark = true))
    }
}
