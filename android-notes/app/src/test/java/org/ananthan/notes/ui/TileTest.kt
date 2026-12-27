package org.ananthan.notes.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import org.ananthan.notes.ui.common.hueOf
import org.ananthan.notes.ui.common.initials
import org.ananthan.notes.ui.common.tileColors
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** A notebook or a person looks the same here as on the website: same letters, same colour. */
class TileTest {
    @Test fun lettersAreTheFirstOfTwoWordsOrTheFirstTwo() {
        assertEquals("OG", initials("Operations gallery"))
        assertEquals("PR", initials("Projects"))
        assertEquals("AB", initials("  ann   bee  cee "))
        assertEquals("X", initials("x"))
        assertEquals("?", initials("   "))
    }

    // Sums of the letters' codes, modulo the website's twelve hues
    @Test fun aNameAlwaysGetsTheWebsitesHue() {
        assertEquals(listOf(148, 212, 28, 262, 340, 186, 48, 236, 168, 300, 96, 200)[("Work".sumOf { it.code }) % 12].toFloat(), hueOf("Work"))
        assertEquals(148f, hueOf(""))
    }

    @Test fun lettersCanBeReadOnAnyColour() {
        fun contrast(a: Color, b: Color): Double {
            val (hi, lo) = listOf(a.luminance() + 0.05, b.luminance() + 0.05).sortedDescending()
            return hi / lo
        }
        val chosen = listOf(null, Color(0xFFFFFF00), Color(0xFFF59E0B), Color(0xFF4F46E5), Color(0xFFEC4899), Color(0xFF0EA5E9), Color(0xFF111827), Color(0xFFE5E7EB), Color(0xFF00FF66))
        for (dark in listOf(false, true)) for (c in chosen) {
            val t = tileColors("Work", c, dark)
            assertTrue("$c dark=$dark ${contrast(t.ink, t.behind)}", contrast(t.ink, t.behind) >= 4.5)
        }
    }
}
