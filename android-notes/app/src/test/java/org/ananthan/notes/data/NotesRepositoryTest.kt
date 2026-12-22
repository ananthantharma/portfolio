package org.ananthan.notes.data

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.ananthan.notes.api.NotebookDto
import org.ananthan.notes.api.PageDto
import org.ananthan.notes.api.SectionDto
import org.ananthan.notes.api.TabDto
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.nio.file.Files

@RunWith(RobolectricTestRunner::class)
class NotesRepositoryTest {
    private lateinit var db: NotesDb
    private lateinit var remote: FakeRemote
    private lateinit var files: TabFiles
    private lateinit var repo: NotesRepository

    private val simple = "<p class=\"mb-3\"><span style=\"white-space: pre-wrap;\">Budget for Q1</span></p>"
    private val table = "<table><tr><td>x</td></tr></table>"

    @Before
    fun setUp() {
        db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext<Context>(), NotesDb::class.java).allowMainThreadQueries().build()
        remote = FakeRemote()
        files = TabFiles(Files.createTempDirectory("tabs").toFile())
        repo = NotesRepository(db, files, remote)
        remote.notebooks += NotebookDto("N2", "Personal", order = 1)
        remote.notebooks += NotebookDto("N1", "Work", color = "#4f46e5", order = 0)
        remote.sections += SectionDto("S1", "Meetings", categoryId = "N1", order = 0)
        remote.pages["P1"] = PageDto("P1", "Weekly sync", sectionId = "S1", updatedAt = "u1", order = 0,
            tabs = listOf(TabDto("T1", "Notes", simple, order = 0), TabDto("T2", "Actions", table, order = 1)))
        remote.pages["P2"] = PageDto("P2", "Ideas", categoryId = "N1", content = "<p>old body</p>", updatedAt = "u2")
    }

    @After
    fun tearDown() = db.close()

    @Test
    fun refreshNotebooksFillsListInOrder() = runTest {
        repo.refreshNotebooks()
        assertEquals(listOf("Work", "Personal"), repo.notebooks().first().map { it.name })
        assertEquals("#4f46e5", repo.notebooks().first()[0].color)
    }

    @Test
    fun refreshRemovesNotebooksGoneFromWebsite() = runTest {
        repo.refreshNotebooks()
        remote.notebooks.removeAll { it._id == "N2" }
        repo.refreshNotebooks()
        assertEquals(listOf("Work"), repo.notebooks().first().map { it.name })
    }

    @Test
    fun refreshNotebookLoadsSectionsAndRootPages() = runTest {
        repo.refreshNotebook("N1")
        assertEquals(listOf("Meetings"), repo.sections("N1").first().map { it.name })
        assertEquals(listOf("Ideas"), repo.rootPages("N1").first().map { it.title })
        repo.refreshSection("S1")
        assertEquals(listOf("Weekly sync"), repo.sectionPages("S1").first().map { it.title })
    }

    @Test
    fun openPageStoresTabsAndMarksEditable() = runTest {
        repo.openPage("P1")
        val page = repo.page("P1").first()!!
        assertTrue(page.page.hasLocalCopy)
        assertEquals(listOf("Notes", "Actions"), page.tabs.map { it.title })
        assertEquals(listOf(true, false), page.tabs.map { it.editable })
        assertEquals(simple, repo.tabHtml("P1", "T1"))
        assertEquals("Budget for Q1", page.page.preview)
    }

    @Test
    fun pageWithoutTabsBecomesOneDefaultTab() = runTest {
        repo.openPage("P2")
        val page = repo.page("P2").first()!!
        assertEquals(1, page.tabs.size)
        assertEquals(DEFAULT_TAB, page.tabs[0].key)
        assertEquals("Ideas", page.tabs[0].title)
        assertEquals("<p>old body</p>", repo.tabHtml("P2", DEFAULT_TAB))
    }

    @Test
    fun storesAndReadsFiveMegabyteTab() = runTest {
        val big = "<p>" + "x".repeat(5 * 1024 * 1024) + "</p>"
        remote.pages["P3"] = PageDto("P3", "Huge", sectionId = "S1", updatedAt = "u3", tabs = listOf(TabDto("T9", "Pics", big)))
        repo.openPage("P3")
        assertEquals(big.length, repo.tabHtml("P3", "T9")!!.length)
        assertNotNull(repo.page("P3").first())
        assertTrue(repo.page("P3").first()!!.page.searchText.length <= 20_000)
    }

    @Test
    fun openPageOfflineKeepsLocalCopy() = runTest {
        repo.openPage("P1")
        remote.offline = true
        val result = runCatching { repo.openPage("P1") }
        assertTrue(result.isFailure)
        assertEquals(simple, repo.tabHtml("P1", "T1"))
    }

    @Test
    fun pageDeletedOnWebsiteIsRemovedLocally() = runTest {
        repo.openPage("P1")
        remote.pages.remove("P1")
        repo.openPage("P1")
        assertNull(repo.page("P1").first())
        assertNull(repo.tabHtml("P1", "T1"))
    }

    @Test
    fun offlineSearchMatchesTitleAndText() = runTest {
        repo.openPage("P1"); repo.openPage("P2")
        assertEquals(listOf("Weekly sync"), repo.search("budget", online = false).map { it.title })
        assertEquals(listOf("Ideas"), repo.search("idea", online = false).map { it.title })
    }

    @Test
    fun onlineSearchUsesWebsite() = runTest {
        val found = repo.search("weekly", online = true)
        assertEquals(listOf("Weekly sync"), found.map { it.title })
        assertNotNull(db.pages().get("P1"))
    }

    @Test
    fun refreshKeepsPageWithPendingWork() = runTest {
        repo.refreshSection("S1")
        db.outbox().upsertEdit(PendingEdit("P1", baseUpdatedAt = "u1", editedKeys = setOf("T1")))
        remote.pages.remove("P1")
        repo.refreshSection("S1")
        assertEquals(listOf("Weekly sync"), repo.sectionPages("S1").first().map { it.title })
    }

    @Test
    fun listRefreshKeepsLocalCopyFlags() = runTest {
        repo.openPage("P1")
        repo.refreshSection("S1")
        val p = db.pages().get("P1")!!
        assertTrue(p.hasLocalCopy)
        assertEquals("Budget for Q1", p.preview)
        assertFalse(p.isLocalOnly)
    }

    @Test
    fun refreshFlaggedBringsInPagesFromEveryNotebookAndClearsOldFlags() = runTest {
        remote.pages["F1"] = PageDto("F1", "Call plumber", sectionId = "S9", isFlagged = true, updatedAt = "f1")
        remote.pages["F2"] = PageDto("F2", "Old flag", sectionId = "S9", isFlagged = true, updatedAt = "f2")
        repo.refreshFlagged()
        assertEquals(setOf("F1", "F2"), repo.flagged().first().map { it.id }.toSet())
        remote.pages["F2"] = remote.pages["F2"]!!.copy(isFlagged = false)
        repo.refreshFlagged()
        assertEquals(listOf("F1"), repo.flagged().first().map { it.id })
        assertNotNull(db.pages().get("F2"))
    }
}
