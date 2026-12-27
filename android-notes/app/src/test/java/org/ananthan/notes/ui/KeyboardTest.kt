package org.ananthan.notes.ui

import android.view.inspector.WindowInspector
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.Text
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.junit4.ComposeContentTestRule
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performScrollToIndex
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import org.ananthan.notes.ui.common.Composer
import org.ananthan.notes.ui.common.Frame
import org.ananthan.notes.ui.common.FrameTop
import org.ananthan.notes.ui.theme.NotesTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** Tells every window what the phone's own bars and its keyboard cover, as Android does. */
fun ComposeContentTestRule.phoneCovers(top: Dp = 0.dp, bottom: Dp = 24.dp, keyboard: Dp = 0.dp) {
    fun px(d: Dp) = with(density) { d.roundToPx() }
    val insets = WindowInsetsCompat.Builder()
        .setInsets(WindowInsetsCompat.Type.statusBars(), Insets.of(0, px(top), 0, 0))
        .setInsets(WindowInsetsCompat.Type.navigationBars(), Insets.of(0, 0, 0, px(bottom)))
        .setInsets(WindowInsetsCompat.Type.ime(), Insets.of(0, 0, 0, px(keyboard)))
        .setVisible(WindowInsetsCompat.Type.ime(), keyboard > 0.dp).build()
    runOnUiThread { WindowInspector.getGlobalWindowViews().forEach { ViewCompat.dispatchApplyWindowInsets(it, insets) } }
    waitForIdle()
}

@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h891dp-xxhdpi")
class KeyboardTest {
    @get:Rule val compose = createComposeRule()
    private val keyboard get() = compose.onRoot().fetchSemanticsNode().size.height - with(compose.density) { 300.dp.toPx() }

    @Test fun endOfASearchedListCanBeReached() {
        compose.setContent {
            NotesTheme(dark = false) {
                Frame(top = { FrameTop("Contacts") }) { bottom -> LazyColumn(contentPadding = PaddingValues(bottom = bottom)) { items(40) { Text("Row $it", Modifier.height(48.dp)) } } }
            }
        }
        compose.phoneCovers(keyboard = 300.dp)
        compose.onNode(hasScrollToIndexAction()).performScrollToIndex(39)
        val end = compose.onNodeWithText("Row 39").fetchSemanticsNode().boundsInRoot.bottom
        assertTrue("the last row ends at $end, the keyboard starts at $keyboard", end <= keyboard)
    }

    @Test fun lineToTypeInStandsOnTheKeyboard() {
        compose.setContent {
            NotesTheme(dark = false) {
                Frame(top = { FrameTop("Tasks") }, foot = { Composer("", {}, "Add a task", {}) {} }) { bottom ->
                    LazyColumn(contentPadding = PaddingValues(bottom = bottom)) { items(40) { Text("Row $it", Modifier.height(48.dp)) } }
                }
            }
        }
        compose.phoneCovers(keyboard = 300.dp)
        val line = compose.onNodeWithContentDescription("Add a task").fetchSemanticsNode().boundsInRoot
        assertEquals(keyboard, line.bottom, with(compose.density) { 8.dp.toPx() })
        compose.onNode(hasScrollToIndexAction()).performScrollToIndex(39)
        val gap = line.top - compose.onNodeWithText("Row 39").fetchSemanticsNode().boundsInRoot.bottom
        assertTrue("$gap px between the last row and the line", gap >= 0 && gap < with(compose.density) { 40.dp.toPx() })
    }
}
