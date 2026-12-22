package org.ananthan.notes.shots

import org.ananthan.notes.auth.SessionState
import org.ananthan.notes.data.NotebookEntity
import org.ananthan.notes.data.PageEntity
import org.ananthan.notes.data.SectionEntity
import org.ananthan.notes.ui.home.HomeActions
import org.ananthan.notes.ui.home.HomeScreen
import org.ananthan.notes.ui.home.HomeUi
import org.ananthan.notes.ui.notebook.NotebookScreen
import org.ananthan.notes.ui.notebook.NotebookUi
import org.ananthan.notes.ui.search.SearchScreen
import org.ananthan.notes.ui.search.SearchUi
import org.ananthan.notes.ui.signin.SignInScreen
import org.junit.Test
import androidx.compose.foundation.layout.padding

object Sample {
    val notebooks = listOf(
        NotebookEntity("N1", "Work", "#4f46e5", "briefcase", flaggedCount = 2),
        NotebookEntity("N2", "Personal", "#ec4899", "heart"),
        NotebookEntity("N3", "Vendors", "#0ea5e9", "store", kind = "vendor"),
        NotebookEntity("N4", "Ideas", "#f59e0b", "lightbulb", importantCount = 3),
    )
    val pages = listOf(
        PageEntity("P1", "Weekly sync", sectionId = "S1", preview = "Agenda: hiring plan, Q1 budget, launch checklist and owners.", updatedAt = "2026-12-22T09:00:00Z", isStarred = true, hasLocalCopy = true),
        PageEntity("P2", "Budget ideas for 2027", notebookId = "N4", preview = "Move hosting to yearly billing; cut unused SaaS seats.", updatedAt = "2026-12-21T09:00:00Z", isFlagged = true),
        PageEntity("P3", "Trip to Kandy", sectionId = "S2", preview = "Train tickets, hotel near the lake, tea estate visit.", updatedAt = "2026-12-15T09:00:00Z", isLocalOnly = true),
    )
}

class BrowseShots : ScreenShots() {
    private val home = HomeUi(Sample.notebooks, Sample.pages, Sample.pages.take(1), Sample.pages.drop(1).take(1), SessionState.SignedIn, "ananthan", pending = 2, loaded = true)

    @Test fun home() = shot("home") { HomeScreen(home, HomeActions()) }
    @Test fun homeDark() = shot("home-dark", dark = true) { HomeScreen(home, HomeActions()) }
    @Test fun homeSignedOut() = shot("home-signed-out") { HomeScreen(home.copy(session = SessionState.Expired, offline = true), HomeActions()) }
    @Test fun signIn() = shot("sign-in") { SignInScreen(onSignIn = {}) }
    @Test fun notebook() = shot("notebook") {
        NotebookScreen(NotebookUi(Sample.notebooks[0], listOf(SectionEntity("S1", "N1", "Meetings", icon = "calendar"), SectionEntity("S2", "N1", "Projects", "#10b981", "code"), SectionEntity("S3", "N1", "Vendors", "#0ea5e9"), SectionEntity("S4", "N1", "People", null)), Sample.pages.drop(1), loaded = true),
            {}, {}, {}, {}, {})
    }
    @Test fun homeWithBar() = shot("home-bar") {
        androidx.compose.material3.Scaffold(bottomBar = { org.ananthan.notes.ui.common.BottomBar(org.ananthan.notes.ui.common.Tab.Home) {} }) { p ->
            androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.padding(p)) { HomeScreen(home, HomeActions()) }
        }
    }
    @Test fun section() = shot("section") {
        org.ananthan.notes.ui.section.SectionScreen(org.ananthan.notes.ui.section.SectionUi(SectionEntity("S1", "N1", "Meetings"), Sample.pages, loaded = true), {}, {}, {}, {}, notebookName = "Work")
    }
    @Test fun search() = shot("search") { SearchScreen(SearchUi("budget", Sample.pages.take(2), searched = true), {}, {}, {}) }
}
