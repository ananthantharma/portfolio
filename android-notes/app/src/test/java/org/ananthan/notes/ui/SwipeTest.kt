package org.ananthan.notes.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeLeft
import androidx.compose.ui.test.swipeRight
import androidx.compose.ui.unit.dp
import org.ananthan.notes.remember.ParkedItem
import org.ananthan.notes.shots.Sample
import org.ananthan.notes.ui.common.SwipeAct
import org.ananthan.notes.ui.common.Swipeable
import org.ananthan.notes.ui.remember.RememberActions
import org.ananthan.notes.ui.remember.RememberScreen
import org.ananthan.notes.ui.remember.RememberUi
import org.ananthan.notes.ui.tasks.TasksActions
import org.ananthan.notes.ui.tasks.TasksScreen
import org.ananthan.notes.ui.theme.NotesTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h891dp-xxhdpi")
class SwipeTest {
    @get:Rule val compose = createComposeRule()
    private val ticket = ParkedItem("a", "Parking ticket", null, 0)
    private val plumber = ParkedItem("b", "Call the plumber", null, 0)
    private var items by mutableStateOf(listOf(ticket, plumber))
    private val tasks = mutableListOf<String>()

    private fun show() = compose.setContent {
        NotesTheme(dark = false) {
            RememberScreen(RememberUi(items), RememberActions(onDelete = { id -> items = items.filter { it.id != id } }, onMakeTask = { tasks += it.id }))
        }
    }

    private fun isInView(text: String) {
        val row = compose.onNodeWithText(text).fetchSemanticsNode().boundsInRoot
        val screen = compose.onRoot().fetchSemanticsNode().boundsInRoot
        assertTrue("$text is at $row, the screen is $screen", row.width > screen.width / 2 && row.left >= 0f && row.right <= screen.right)
    }

    @Test fun aRowSwipedAwayAndBroughtBackIsThereAgain() {
        show()
        compose.onNodeWithText("Parking ticket").performTouchInput { swipeLeft() }
        compose.waitForIdle()
        assertEquals(listOf("b"), items.map { it.id })
        compose.runOnIdle { items = listOf(ticket, plumber) } // Undo
        compose.waitForIdle()
        isInView("Parking ticket")
        // … and can be swiped again
        compose.onNodeWithText("Parking ticket").performTouchInput { swipeLeft() }
        compose.waitForIdle()
        assertEquals(listOf("b"), items.map { it.id })
    }

    private var done = 0

    /** One row alone: right does something and stays, left does nothing. */
    private fun row(): SemanticsNodeInteraction {
        compose.setContent {
            NotesTheme(dark = false) {
                Swipeable(SwipeAct("Done", Icons.Rounded.Check, Color.Green, Color.White, stays = true) { done++ }, null) { Box(Modifier.fillMaxWidth().height(48.dp).testTag("row")) }
            }
        }
        return compose.onNodeWithTag("row")
    }

    /** Pulls the row by [parts] of its width, one after the other, each in [ms] milliseconds. */
    private fun SemanticsNodeInteraction.pull(vararg parts: Float, ms: Long = 200, letGo: Boolean = true) {
        performTouchInput {
            down(centerLeft + Offset(width * 0.1f, 0f))
            parts.forEach { p -> repeat(10) { moveBy(Offset(width * p / 10, 0f), ms / 10) } }
        }
        compose.waitForIdle()
        if (letGo) performTouchInput { advanceEventTime(if (ms < 100) 5 else 300); up() }
        compose.waitForIdle()
    }

    private fun assertDone(times: Int) {
        assertEquals("done", times, done)
        assertEquals("back in its place", 0f, compose.onNodeWithTag("row").fetchSemanticsNode().boundsInRoot.left, 0.5f)
    }

    @Test fun happensOnceAndOnlyWhenYouLetGo() {
        val r = row()
        r.pull(0.6f, letGo = false)
        assertEquals("while the finger is still on it", 0, done)
        r.performTouchInput { up() }
        compose.waitForIdle()
        assertDone(1)
    }

    @Test fun aSmallPullDoesNothing() { row().pull(0.2f); assertDone(0) }
    @Test fun pulledBackDoesNothing() { row().pull(0.6f, -0.5f); assertDone(0) }
    @Test fun aFlickIsEnough() { row().pull(0.25f, ms = 50); assertDone(1) }
    @Test fun theOtherSideDoesNotMove() { row().pull(0.1f, -0.6f); assertDone(0) }

    @Test fun aTaskSwipedDoneIsTickedOnce() {
        val ticks = mutableListOf<Boolean>()
        compose.setContent { NotesTheme(dark = false) { TasksScreen(Sample.tasks, TasksActions(onToggle = { _, on -> ticks += on })) } }
        compose.onNodeWithText("Review rate card").performTouchInput { swipeRight() }
        compose.waitForIdle()
        assertEquals(listOf(true), ticks)
        isInView("Review rate card")
    }

    @Test fun aRowMadeIntoATaskStaysUntilTheTaskIsSaved() {
        show()
        compose.onNodeWithText("Call the plumber").performTouchInput { swipeRight() }
        compose.waitForIdle()
        assertEquals(listOf("b"), tasks)
        isInView("Call the plumber")
    }
}
