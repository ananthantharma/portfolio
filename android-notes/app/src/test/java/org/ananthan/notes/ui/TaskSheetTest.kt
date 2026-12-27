package org.ananthan.notes.ui

import androidx.activity.ComponentDialog
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import org.ananthan.notes.tasks.TaskEntity
import org.ananthan.notes.ui.tasks.TaskForm
import org.ananthan.notes.ui.tasks.TaskSheet
import org.ananthan.notes.ui.theme.NotesTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowDialog

/** What you typed as the next step of the checklist counts, also when you didn't press the arrow behind it. */
@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h891dp-xxhdpi")
class TaskSheetTest {
    @get:Rule val compose = createComposeRule()
    private val task = TaskEntity("1", "Pack for the trip", "None", null)
    private var isOpen by mutableStateOf(true)
    private var draft = TaskForm()
    private val saved = mutableListOf<TaskForm>()
    private val added = mutableListOf<String>()

    private fun show(task: TaskEntity?) = compose.setContent {
        NotesTheme(dark = false) {
            if (isOpen) TaskSheet(task, onDismiss = { isOpen = false }, onSave = { saved += it; isOpen = false }, onAddItem = { added += it }, draft = draft, onDraft = { draft = it })
        }
    }

    private fun typeItem(text: String) { compose.onNode(hasSetTextAction() and hasText("Add an item")).performScrollTo().performTextInput(text); compose.waitForIdle() }
    private fun press(button: String) { compose.onNodeWithText(button).performScrollTo().performClick(); compose.waitForIdle() }
    private fun goBack() { compose.runOnUiThread { (ShadowDialog.getLatestDialog() as ComponentDialog).onBackPressedDispatcher.onBackPressed() }; compose.waitForIdle() }

    @Test fun aNewTaskGetsTheStepYouWereTyping() {
        show(null)
        compose.onNodeWithContentDescription("What needs doing?").performTextInput("Pack")
        typeItem("Passport")
        press("Add task")
        assertEquals(listOf("Passport"), saved.single().items)
    }

    @Test fun aNewTaskPutAwayKeepsTheStepYouWereTyping() {
        show(null)
        typeItem("Passport")
        goBack()
        assertEquals(false, isOpen)
        assertEquals(emptyList<TaskForm>(), saved)
        assertEquals(listOf("Passport"), draft.items)
    }

    @Test fun savingATaskAddsTheStepYouWereTyping() {
        show(task)
        typeItem("Passport")
        press("Save")
        assertEquals(listOf("Passport"), added)
    }

    @Test fun closingATaskAddsTheStepYouWereTypingOnce() {
        show(task)
        typeItem("Passport")
        goBack()
        assertEquals(false, isOpen)
        assertEquals(listOf("Passport"), added)
        assertEquals("nothing else changed", emptyList<TaskForm>(), saved)
    }
}
