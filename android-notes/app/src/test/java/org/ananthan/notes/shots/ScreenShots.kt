package org.ananthan.notes.shots

import android.graphics.Bitmap
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import kotlinx.coroutines.flow.first
import org.ananthan.notes.ui.common.BottomBar
import org.ananthan.notes.ui.common.SheetBody
import org.ananthan.notes.ui.common.SheetHandle
import org.ananthan.notes.ui.common.Tab
import org.ananthan.notes.ui.theme.NotesTheme
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Renders screens to PNG files for a visual check. Runs only when -Pshots=<dir> is given. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "w411dp-h891dp-xxhdpi", sdk = [35])
abstract class ScreenShots {
    @get:Rule val compose = createComposeRule()

    /** One picture; [act] taps its way to what should be on it. */
    protected fun shot(name: String, dark: Boolean = false, act: () -> Unit = {}, content: @Composable () -> Unit) = pictures(listOf(name to dark), act, content)

    /** The same in light and in dark: "name" and "name-dark". */
    protected fun both(name: String, act: () -> Unit = {}, content: @Composable () -> Unit) = pictures(listOf(name to false, "$name-dark" to true), act, content)

    private fun pictures(which: List<Pair<String, Boolean>>, act: () -> Unit, content: @Composable () -> Unit) {
        val dir = System.getProperty("shots")
        assumeTrue(!dir.isNullOrEmpty())
        File(dir!!).mkdirs()
        var now by mutableStateOf(which.first())
        compose.setContent { key(now.first) { NotesTheme(dark = now.second) { content() } } }
        which.forEach { one ->
            now = one
            compose.waitForIdle()
            act()
            // Long enough for a sheet to have come up
            repeat(3) { compose.mainClock.advanceTimeBy(600); compose.waitForIdle() }
            // The whole display: a sheet, a menu or a dialog is a window of its own
            val picture = InstrumentationRegistry.getInstrumentation().uiAutomation.takeScreenshot()
            File(dir, "${one.first}.png").outputStream().use { picture.compress(Bitmap.CompressFormat.PNG, 100, it) }
        }
    }

    /** A row dragged to the side and held there. */
    protected fun drag(text: String, by: Float) = compose.onAllNodesWithText(text)[0].performTouchInput {
        if (held) cancel()
        held = true
        down(center); repeat(8) { moveBy(Offset(by * density / 8, 0f)) }
    }
    private var held = false
    /** Lets a sheet come up before the next tap. */
    protected fun settle() { compose.mainClock.advanceTimeBy(700); compose.waitForIdle() }
    protected fun tap(text: String, part: Boolean = false) = compose.onAllNodesWithText(text, substring = part)[0].performClick()
    protected fun press(label: String) = compose.onAllNodesWithContentDescription(label)[0].performClick()

    /** A screen as it stands over the bar of tabs. */
    @Composable
    protected fun Tabbed(tab: Tab, content: @Composable () -> Unit) =
        Scaffold(bottomBar = { BottomBar(tab, mapOf(Tab.Remember to 5)) {} }, contentWindowInsets = WindowInsets(0)) { p -> Box(Modifier.padding(p).consumeWindowInsets(p)) { content() } }

    /** What goes into a sheet, as it stands over a screen. */
    @Composable
    protected fun InSheet(title: String? = null, help: String? = null, scrolls: Boolean = true, tools: @Composable RowScope.() -> Unit = {}, content: @Composable ColumnScope.() -> Unit) =
        Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.surface).background(Color.Black.copy(alpha = 0.32f)), contentAlignment = Alignment.BottomCenter) {
            Surface(Modifier.padding(top = 48.dp), shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp), color = MaterialTheme.colorScheme.surface) {
                Column { SheetHandle(); SheetBody(title, help, scrolls, tools, content) }
            }
        }
}
