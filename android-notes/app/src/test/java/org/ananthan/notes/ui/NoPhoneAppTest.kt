package org.ananthan.notes.ui

import android.content.ActivityNotFoundException
import android.content.ContextWrapper
import android.content.Intent
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import org.ananthan.notes.shots.Sample
import org.ananthan.notes.ui.records.ContactActions
import org.ananthan.notes.ui.records.ContactsScreen
import org.ananthan.notes.ui.records.RecordsUi
import org.ananthan.notes.ui.theme.NotesTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h891dp-xxhdpi")
class NoPhoneAppTest {
    @get:Rule val compose = createComposeRule()

    @Test fun callingFromTheListWithoutAPhoneAppDoesNotCrash() {
        val asked = mutableListOf<String?>()
        compose.setContent {
            val ctx = LocalContext.current
            val tablet = object : ContextWrapper(ctx) {
                override fun startActivity(intent: Intent) { asked += intent.action; throw ActivityNotFoundException() }
            }
            CompositionLocalProvider(LocalContext provides tablet) { NotesTheme(dark = false) { ContactsScreen(RecordsUi(Sample.people, Sample.people), ContactActions()) } }
        }
        compose.onNodeWithContentDescription("Call Amara Okafor").performClick()
        compose.waitForIdle()
        assertEquals(listOf<String?>(Intent.ACTION_DIAL), asked)
    }
}
