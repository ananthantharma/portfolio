package org.ananthan.notes.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import org.ananthan.notes.ui.theme.PaperDark
import org.ananthan.notes.ui.theme.PaperLight
import org.ananthan.notes.ui.theme.paperScheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ThemeTest {
    private fun contrast(a: Color, b: Color): Double {
        val (l1, l2) = listOf(a.luminance() + 0.05, b.luminance() + 0.05).sortedDescending()
        return (l1 / l2).toDouble()
    }

    @Test
    fun paletteIsTheSameOnEveryPhone() {
        assertEquals(PaperLight, paperScheme(dark = false))
        assertEquals(PaperDark, paperScheme(dark = true))
    }

    @Test
    fun lightIsWarmCreamPaper() {
        val bg = PaperLight.background
        assertTrue("background is light", bg.luminance() > 0.85f)
        assertTrue("background is warm (red > blue)", bg.red > bg.blue)
        assertTrue("primary is terracotta (red-dominant)", PaperLight.primary.red > PaperLight.primary.green && PaperLight.primary.red > PaperLight.primary.blue)
    }

    @Test
    fun textStaysReadable() {
        for (s in listOf(PaperLight, PaperDark)) {
            assertTrue("body text", contrast(s.onBackground, s.background) >= 7.0)
            assertTrue("secondary text", contrast(s.onSurfaceVariant, s.surface) >= 4.5)
            assertTrue("button text", contrast(s.onPrimary, s.primary) >= 4.5)
            assertTrue("card text", contrast(s.onSurface, s.surfaceContainerLowest) >= 7.0)
        }
    }
}
