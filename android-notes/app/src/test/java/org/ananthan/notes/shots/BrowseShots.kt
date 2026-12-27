package org.ananthan.notes.shots

import kotlinx.coroutines.flow.drop
import org.ananthan.notes.auth.SessionState
import org.ananthan.notes.data.SectionEntity
import org.ananthan.notes.data.SyncProblem
import org.ananthan.notes.ui.common.Tab
import org.ananthan.notes.ui.home.HomeActions
import org.ananthan.notes.ui.home.HomeScreen
import org.ananthan.notes.ui.home.HomeUi
import org.ananthan.notes.ui.lists.PageList
import org.ananthan.notes.ui.lists.PageListScreen
import org.ananthan.notes.ui.notebook.NotebookScreen
import org.ananthan.notes.ui.notebook.NotebookUi
import org.ananthan.notes.ui.search.SearchScreen
import org.ananthan.notes.ui.search.SearchUi
import org.ananthan.notes.ui.section.SectionScreen
import org.ananthan.notes.ui.section.SectionUi
import org.ananthan.notes.ui.settings.SettingsActions
import org.ananthan.notes.ui.settings.SettingsScreen
import org.ananthan.notes.ui.settings.SettingsUi
import org.ananthan.notes.ui.signin.SignInScreen
import org.junit.Test

class BrowseShots : ScreenShots() {
    private val sections = listOf(SectionEntity("S1", "N1", "Meetings", icon = "calendar"), SectionEntity("S2", "N1", "Projects", "#10b981", "code"), SectionEntity("S3", "N1", "Vendors", "#0ea5e9"), SectionEntity("S4", "N1", "People", null))
    @Test fun homeSignedOut() = both("home-signed-out") { Tabbed(Tab.Home) { HomeScreen(Sample.home.copy(session = SessionState.Expired, offline = true, pending = 2), HomeActions()) } }
    @Test fun homeEmpty() = both("home-empty") { Tabbed(Tab.Home) { HomeScreen(HomeUi(session = SessionState.SignedIn, loaded = true), HomeActions()) } }
    @Test fun signIn() = both("sign-in") { SignInScreen(onSignIn = {}) }
    @Test fun notebook() = both("notebook") { NotebookScreen(NotebookUi(Sample.notebooks[0], sections, Sample.pages.drop(1), loaded = true), {}, {}, {}, {}, {}) }
    @Test fun section() = both("section") { SectionScreen(SectionUi(SectionEntity("S1", "N1", "Meetings"), Sample.pages, loaded = true), {}, {}, {}, {}, notebookName = "Work") }
    @Test fun sectionEmpty() = both("section-empty") { SectionScreen(SectionUi(SectionEntity("S1", "N1", "Meetings"), emptyList(), loaded = true), {}, {}, {}, {}, notebookName = "Work") }
    @Test fun starred() = both("starred") { PageListScreen(PageList.Starred, Sample.pages.take(3), {}, {}, false) {} }
    @Test fun search() = both("search") { SearchScreen(SearchUi("budget", Sample.pages.take(2), searched = true), {}, {}, {}) }
    @Test fun settings() = both("settings") {
        SettingsScreen(SettingsUi("someone@example.com", changes = 2, files = 1, problems = listOf(SyncProblem("P2", "Budget ideas for 2027", "Someone else changed this page.")), version = "2.0.0"), SettingsActions())
    }
}
