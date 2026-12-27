package org.ananthan.notes.ui

import android.Manifest
import android.app.Application
import android.content.ComponentName
import android.content.IntentFilter
import android.os.Bundle
import android.os.Looper
import android.speech.RecognitionService
import android.speech.SpeechRecognizer
import androidx.activity.ComponentDialog
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.core.app.ApplicationProvider
import org.ananthan.notes.api.DraftTask
import org.ananthan.notes.ui.tasks.Review
import org.ananthan.notes.ui.tasks.SharedCapture
import org.ananthan.notes.ui.tasks.TasksActions
import org.ananthan.notes.ui.tasks.TasksScreen
import org.ananthan.notes.ui.tasks.TasksUi
import org.ananthan.notes.ui.theme.NotesTheme
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowDialog
import org.robolectric.shadows.ShadowSpeechRecognizer

/** What you said, and the tasks made of it, survive a sheet that is swiped away by accident. */
@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h891dp-xxhdpi")
class SpeakTest {
    @get:Rule val compose = createComposeRule()
    private var ui by mutableStateOf(TasksUi(loaded = true))
    private var shared by mutableStateOf<SharedCapture?>(null)
    private val heard = mutableListOf<String>()
    private val plumber = Review("call the plumber", listOf(DraftTask("Call the plumber")), true)

    @Before fun aPhoneThatListens() {
        val app = ApplicationProvider.getApplicationContext<Application>()
        shadowOf(app).grantPermissions(Manifest.permission.RECORD_AUDIO)
        val service = ComponentName(app, "Listener")
        shadowOf(app.packageManager).addServiceIfNotPresent(service)
        shadowOf(app.packageManager).addIntentFilterForService(service, IntentFilter(RecognitionService.SERVICE_INTERFACE))
    }

    private fun show() = compose.setContent {
        NotesTheme(dark = false) {
            TasksScreen(ui, TasksActions(onHeard = { heard += it }, onDismissReview = { ui = ui.copy(review = null, thinking = false) }, onReview = { ui = ui.copy(review = it) }), shared = shared)
        }
    }

    private fun speak(words: String) {
        compose.onNodeWithContentDescription("Speak tasks").performClick()
        settle()
        shadowOf(ShadowSpeechRecognizer.getLatestSpeechRecognizer())
            .triggerOnPartialResults(Bundle().apply { putStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION, arrayListOf(words)) })
        settle()
    }
    private fun settle() { compose.waitForIdle(); shadowOf(Looper.getMainLooper()).idle(); compose.waitForIdle() }
    private fun goBack() { compose.runOnUiThread { (ShadowDialog.getLatestDialog() as ComponentDialog).onBackPressedDispatcher.onBackPressed() }; settle() }
    private fun undo() { compose.onNodeWithText("Undo").performClick(); settle() }

    @Test fun tasksMadeOfWhatYouSaidCanBeBroughtBack() {
        show(); speak("call the plumber")
        ui = ui.copy(review = plumber); settle()
        compose.onNodeWithText("1 task").assertIsDisplayed()
        goBack()
        compose.onNodeWithText("1 task").assertDoesNotExist()
        compose.onNodeWithText("Task not added").assertIsDisplayed()
        undo()
        compose.onNodeWithText("1 task").assertIsDisplayed()
        compose.onNodeWithText("Call the plumber").assertIsDisplayed()
    }

    @Test fun wordsSaidCountAfterAllWhenTheSheetWentTooEarly() {
        show(); speak("call the plumber")
        goBack()
        assertEquals(emptyList<String>(), heard)
        undo()
        assertEquals(listOf("call the plumber"), heard)
    }

    @Test fun nothingSaidIsNothingToBringBack() {
        show(); speak("")
        goBack()
        compose.onNodeWithText("Undo").assertDoesNotExist()
    }

    @Test fun aTaskMadeOfPastedTextCanBeBroughtBack() {
        show()
        compose.onNodeWithContentDescription("Make a task from text or a screenshot").performClick(); settle()
        ui = ui.copy(review = plumber); settle()
        goBack()
        undo()
        compose.onNodeWithText("Call the plumber").assertIsDisplayed()
    }

    @Test fun somethingSharedIntoTheAppIsShownNotTheTasksFromBefore() {
        show(); speak("call the plumber")
        ui = ui.copy(review = plumber); settle()
        shared = SharedCapture("Invoice 4417 is due on Friday", null); settle()
        compose.onNodeWithText("Invoice 4417 is due on Friday").assertIsDisplayed()
        compose.onNodeWithText("Call the plumber").assertDoesNotExist()
    }
}
