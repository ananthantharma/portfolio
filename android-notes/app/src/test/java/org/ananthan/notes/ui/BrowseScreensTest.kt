package org.ananthan.notes.ui

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import org.ananthan.notes.auth.SessionState
import org.ananthan.notes.data.NotebookEntity
import org.ananthan.notes.data.PageEntity
import org.ananthan.notes.ui.home.HomeActions
import org.ananthan.notes.ui.home.HomeScreen
import org.ananthan.notes.ui.home.HomeUi
import org.ananthan.notes.ui.signin.SignInScreen
import org.ananthan.notes.ui.theme.NotesTheme
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h891dp-xxhdpi")
class BrowseScreensTest {
    @get:Rule val compose = createComposeRule()

    private val ui = HomeUi(
        notebooks = listOf(NotebookEntity("N1", "Work", "#4f46e5"), NotebookEntity("N2", "Personal")),
        recent = listOf(PageEntity("P1", "Weekly sync", preview = "Agenda and owners")),
        session = SessionState.SignedIn,
        loaded = true,
    )

    @Test
    fun homeShowsNotebooksAndRecent() {
        compose.setContent { NotesTheme { HomeScreen(ui, HomeActions()) } }
        compose.onNodeWithText("Work").assertIsDisplayed()
        compose.onNodeWithText("Weekly sync").assertIsDisplayed()
    }

    @Test
    fun signedOutBannerOffersSignIn() {
        var asked = false
        compose.setContent { NotesTheme { HomeScreen(ui.copy(session = SessionState.Expired), HomeActions(onSignIn = { asked = true })) } }
        compose.onNodeWithText("Signed out — sign in again").assertIsDisplayed()
        compose.onNodeWithText("Sign in").performClick()
        assertTrue(asked)
    }

    @Test
    fun pendingChangesAreShown() {
        compose.setContent { NotesTheme { HomeScreen(ui.copy(pending = 3), HomeActions()) } }
        compose.onNodeWithText("3 changes waiting to sync").assertIsDisplayed()
    }

    @Test
    fun signInScreenHasGoogleButton() {
        var clicked = false
        compose.setContent { NotesTheme { SignInScreen(onSignIn = { clicked = true }) } }
        compose.onNodeWithText("Continue with Google").performClick()
        assertTrue(clicked)
    }
}
