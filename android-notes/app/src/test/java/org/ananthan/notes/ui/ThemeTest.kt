package org.ananthan.notes.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import org.ananthan.notes.ui.theme.DarkColors
import org.ananthan.notes.ui.theme.DarkTones
import org.ananthan.notes.ui.theme.LightColors
import org.ananthan.notes.ui.theme.LightTones
import org.ananthan.notes.ui.theme.notesColors
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ThemeTest {
    private fun contrast(a: Color, b: Color): Double {
        val (l1, l2) = listOf(a.luminance() + 0.05, b.luminance() + 0.05).sortedDescending()
        return l1 / l2
    }

    @Test
    fun paletteIsTheSameOnEveryPhone() {
        assertEquals(LightColors, notesColors(dark = false))
        assertEquals(DarkColors, notesColors(dark = true))
    }

    @Test
    fun lightIsTheNotesPageOnTheWebsite() {
        assertEquals("frame", Color(0xFFF3F6F3), LightColors.background)
        assertEquals("page", Color.White, LightColors.surface)
        assertEquals("ink", Color(0xFF17201A), LightColors.onSurface)
        assertEquals("accent", Color(0xFF2C5F43), LightColors.primary)
    }

    @Test
    fun textStaysReadable() {
        for ((name, s) in listOf("light" to LightColors, "dark" to DarkColors)) for (behind in listOf(s.background, s.surface, s.surfaceContainerLow)) {
            assertTrue("$name body text", contrast(s.onSurface, behind) >= 7.0)
            assertTrue("$name quiet text", contrast(s.onSurfaceVariant, behind) >= 4.5)
            assertTrue("$name faint text", contrast(s.outline, behind) >= 4.5)
            assertTrue("$name accent words", contrast(s.primary, behind) >= 4.5)
            assertTrue("$name warnings", contrast(s.error, behind) >= 4.5)
        }
        for (s in listOf(LightColors, DarkColors)) {
            assertTrue("button", contrast(s.onPrimary, s.primary) >= 4.5)
            assertTrue("chosen chip", contrast(s.onPrimaryContainer, s.primaryContainer) >= 4.5)
            assertTrue("soft button", contrast(s.onSecondaryContainer, s.secondaryContainer) >= 4.5)
            assertTrue("note to read", contrast(s.onTertiaryContainer, s.tertiaryContainer) >= 4.5)
            assertTrue("error panel", contrast(s.onErrorContainer, s.errorContainer) >= 4.5)
            assertTrue("message at the bottom", contrast(s.inverseOnSurface, s.inverseSurface) >= 7.0)
        }
    }

    @Test
    fun namedColoursReadAsTextInBothLooks() {
        for ((scheme, tones) in listOf(LightColors to LightTones, DarkColors to DarkTones)) {
            for (c in listOf(tones.up, tones.due, tones.high, tones.low, tones.info)) assertTrue("$c", contrast(c, scheme.surface) >= 4.5)
            for (c in listOf(tones.star, tones.medium)) assertTrue("$c", contrast(c, scheme.surface) >= 3.0)
            assertTrue("paid", contrast(tones.up, tones.upSoft) >= 4.5)
            assertTrue("pending", contrast(tones.due, tones.dueSoft) >= 4.5)
            assertTrue("info", contrast(tones.info, tones.infoSoft) >= 4.5)
        }
    }
}
