package org.ananthan.notes.ui

import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.test.junit4.createComposeRule
import org.ananthan.notes.ui.common.smallPicture
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE) // real bitmaps
class SmallPictureTest {
    @get:Rule val compose = createComposeRule()
    private var key by mutableStateOf<String?>(null)
    private val reads = mutableListOf<String>()
    private val seen = mutableListOf<Int?>()

    /** A row that reads its picture; null from [width] is a picture that couldn't be read. */
    private fun show(width: (String) -> Int?) = compose.setContent {
        key?.let { k ->
            val picture = smallPicture(k) { reads += k; width(k)?.let { ImageBitmap(it, 1) } }
            SideEffect { seen += picture?.width }
        }
    }

    private fun turnTo(k: String?): List<Int?> { seen.clear(); key = k; compose.waitForIdle(); return seen.toList() }

    @Test fun listOpenedAgainShowsItsPicturesAtOnce() {
        show { 5 }
        assertEquals(listOf(null, 5), turnTo("again"))
        turnTo(null)
        assertEquals("no placeholder in between", listOf(5), turnTo("again"))
        assertEquals("and not read twice", listOf("again"), reads)
    }

    @Test fun anotherPictureNeverShowsTheOneBefore() {
        show { if (it == "one") 1 else 2 }
        turnTo("one")
        assertEquals(listOf(null, 2), turnTo("two"))
    }

    @Test fun pictureThatCouldNotBeReadIsTriedAgain() {
        var there = false
        show { if (there) 7 else null }
        assertEquals(listOf(null), turnTo("late"))
        turnTo(null)
        there = true
        assertEquals(listOf(null, 7), turnTo("late"))
    }
}
