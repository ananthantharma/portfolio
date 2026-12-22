package org.ananthan.notes.sync

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.ananthan.notes.api.ApiException
import org.ananthan.notes.api.PageDto
import org.ananthan.notes.api.TabDto
import org.ananthan.notes.data.DEFAULT_TAB
import org.ananthan.notes.data.FakeRemote
import org.ananthan.notes.data.NotesDb
import org.ananthan.notes.data.NotesRepository
import org.ananthan.notes.data.TabFiles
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
class SyncEngineTest {
    private lateinit var db: NotesDb
    private lateinit var remote: FakeRemote
    private lateinit var files: TabFiles
    private lateinit var repo: NotesRepository
    private lateinit var sync: SyncEngine
    private var expiredCalls = 0

    @Before
    fun setUp() {
        db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext<Context>(), NotesDb::class.java).allowMainThreadQueries().build()
        remote = FakeRemote()
        files = TabFiles(Files.createTempDirectory("tabs").toFile())
        repo = NotesRepository(db, files, remote)
        sync = SyncEngine(db, files, remote, repo) { expiredCalls++ }
        remote.pages["P1"] = PageDto("P1", "Weekly sync", sectionId = "S1", updatedAt = "u1",
            tabs = listOf(TabDto("T1", "Notes", "<p>one</p>", order = 0), TabDto("T2", "Actions", "<p>two</p>", order = 1)))
        remote.pages["P2"] = PageDto("P2", "Ideas", categoryId = "N1", content = "<p>legacy</p>", updatedAt = "u2", isFlagged = true)
    }

    @After
    fun tearDown() = db.close()

    @Test
    fun cleanEditPushesOnlyEditedTab() = runTest {
        repo.openPage("P1")
        remote.pages["P1"] = remote.pages["P1"]!!.copy(tabs = remote.pages["P1"]!!.tabs.map { if (it._id == "T2") it.copy(title = "Todo") else it })
        repo.saveTabEdit("P1", "T1", "<p>one edited</p>")
        val report = sync.syncAll()
        assertEquals(1, report.pushed)
        val (id, tabs) = remote.puts.single()
        assertEquals("P1", id)
        assertEquals(listOf("<p>one edited</p>", "<p>two</p>"), tabs.map { it.content })
        assertEquals(listOf("Notes", "Todo"), tabs.map { it.title })
        assertNull(db.outbox().edit("P1"))
        assertEquals(remote.pages["P1"]!!.updatedAt, db.pages().get("P1")!!.updatedAt)
    }

    @Test
    fun changedOnWebsiteBecomesPhoneCopy() = runTest {
        repo.openPage("P1")
        repo.saveTabEdit("P1", "T1", "<p>phone words</p>")
        remote.pages["P1"] = remote.pages["P1"]!!.copy(tabs = listOf(TabDto("T1", "Notes", "<p>website words</p>")), updatedAt = "u-web")
        val report = sync.syncAll()
        assertTrue(remote.puts.isEmpty())
        val copy = remote.posts.single()
        assertEquals("Weekly sync (phone copy)", copy.title)
        assertEquals("S1", copy.sectionId)
        assertEquals("<p>phone words</p>", copy.tabs.single().content)
        assertEquals("Notes", copy.tabs.single().title)
        assertEquals(listOf("Weekly sync (phone copy)"), report.phoneCopies)
        assertEquals("<p>website words</p>", repo.tabHtml("P1", "T1"))
        assertNull(db.outbox().edit("P1"))
        assertNotNull(db.pages().get(copy._id))
    }

    @Test
    fun alreadyAppliedEditIsNotCopied() = runTest {
        repo.openPage("P1")
        repo.saveTabEdit("P1", "T1", "<p>same</p>")
        remote.pages["P1"] = remote.pages["P1"]!!.copy(tabs = listOf(TabDto("T1", "Notes", "<p>same</p>"), TabDto("T2", "Actions", "<p>two</p>", order = 1)), updatedAt = "u-after-lost-reply")
        sync.syncAll()
        assertTrue(remote.posts.isEmpty())
        assertTrue(remote.puts.isEmpty())
        assertNull(db.outbox().edit("P1"))
    }

    @Test
    fun deletedPageBecomesPhoneCopy() = runTest {
        repo.openPage("P1")
        repo.saveTabEdit("P1", "T2", "<p>keep me</p>")
        remote.pages.remove("P1")
        val report = sync.syncAll()
        assertEquals(listOf("Weekly sync (phone copy)"), report.phoneCopies)
        assertEquals("<p>keep me</p>", remote.posts.single().tabs.single().content)
        assertNull(db.pages().get("P1"))
    }

    @Test
    fun missingParentKeepsItemFailed() = runTest {
        val localId = repo.createPage("Trip plan", sectionId = "GONE", notebookId = null, html = "<p>pack</p>")
        remote.createFails = ApiException(400, "Section not found")
        val report = sync.syncAll()
        assertEquals(1, report.failed)
        val row = db.outbox().create(localId)!!
        assertTrue(row.failed)
        assertEquals("Section not found", row.error)
        assertEquals("<p>pack</p>", repo.tabHtml(localId, DEFAULT_TAB))
        assertEquals(1, repo.syncProblems().first().size)
    }

    @Test
    fun authExpiredKeepsOutbox() = runTest {
        repo.openPage("P1")
        repo.saveTabEdit("P1", "T1", "<p>x</p>")
        repo.createPage("New", sectionId = "S1", notebookId = null, html = "<p>n</p>")
        remote.signedOut = true
        val report = sync.syncAll()
        assertTrue(report.authExpired)
        assertEquals(1, expiredCalls)
        assertNotNull(db.outbox().edit("P1"))
        assertEquals(1, db.outbox().creates().size)
        assertEquals(2, repo.pendingCount().first())
        remote.signedOut = false
        sync.syncAll()
        assertEquals(0, repo.pendingCount().first())
    }

    @Test
    fun offlineKeepsOutboxAndSaysSo() = runTest {
        repo.openPage("P1")
        repo.saveTabEdit("P1", "T1", "<p>x</p>")
        remote.offline = true
        val report = sync.syncAll()
        assertTrue(report.offline)
        assertNotNull(db.outbox().edit("P1"))
    }

    @Test
    fun twoEditsSameTabCoalesce() = runTest {
        repo.openPage("P1")
        repo.saveTabEdit("P1", "T1", "<p>a</p>")
        repo.saveTabEdit("P1", "T1", "<p>ab</p>")
        assertEquals("u1", db.outbox().edit("P1")!!.baseUpdatedAt)
        sync.syncAll()
        assertEquals(1, remote.puts.size)
        assertEquals("<p>ab</p>", remote.puts.single().second[0].content)
    }

    @Test
    fun editsToTwoTabsGoInOnePut() = runTest {
        repo.openPage("P1")
        repo.saveTabEdit("P1", "T1", "<p>a</p>")
        repo.saveTabEdit("P1", "T2", "<p>b</p>")
        sync.syncAll()
        assertEquals(listOf("<p>a</p>", "<p>b</p>"), remote.puts.single().second.map { it.content })
    }

    @Test
    fun offlineCreateThenEditSendsOnePost() = runTest {
        val localId = repo.createPage("Quick", sectionId = null, notebookId = "N1", html = "<p>v1</p>")
        repo.saveTabEdit(localId, DEFAULT_TAB, "<p>v2</p>")
        sync.syncAll()
        val post = remote.posts.single()
        assertEquals("<p>v2</p>", post.tabs.single().content)
        assertEquals("N1", post.categoryId)
        assertTrue(remote.puts.isEmpty())
    }

    @Test
    fun createdPageIdSwapped() = runTest {
        val localId = repo.createPage("Quick", sectionId = "S1", notebookId = null, html = "<p>v1</p>")
        sync.syncAll()
        val serverId = remote.posts.single()._id
        assertNull(db.pages().get(localId))
        assertNull(repo.tabHtml(localId, DEFAULT_TAB))
        assertEquals(serverId, repo.resolveId(localId))
        val page = repo.page(serverId).first()!!
        assertFalse(page.page.isLocalOnly)
        val key = page.tabs.single().key
        assertEquals("<p>v1</p>", repo.tabHtml(serverId, key))
        repo.saveTabEdit(serverId, key, "<p>v2</p>")
        sync.syncAll()
        assertEquals(serverId, remote.puts.single().first)
    }

    @Test
    fun defaultTabSavedAsSingleTab() = runTest {
        repo.openPage("P2")
        repo.saveTabEdit("P2", DEFAULT_TAB, "<p>new body</p>")
        sync.syncAll()
        val tabs = remote.puts.single().second
        assertEquals(1, tabs.size)
        assertNull(tabs[0]._id)
        assertEquals("Ideas", tabs[0].title)
        assertEquals("<p>new body</p>", tabs[0].content)
        assertEquals("#ffffff", tabs[0].color)
        assertTrue(tabs[0].isFlagged)
    }

    @Test
    fun phoneCopyTitleFitsLimit() {
        val t = phoneCopyTitle("x".repeat(100))
        assertEquals(100, t.length)
        assertTrue(t.endsWith(" (phone copy)"))
        assertEquals("Short (phone copy)", phoneCopyTitle("Short"))
    }

    @Test
    fun newPageTitleTrimmedTo100AndBlankBecomesUntitled() = runTest {
        val id = repo.createPage("  " + "y".repeat(150) + "  ", "S1", null, "<p></p>")
        assertEquals(100, db.pages().get(id)!!.title.length)
        val id2 = repo.createPage("   ", "S1", null, "<p></p>")
        assertEquals("Untitled", db.pages().get(id2)!!.title)
    }

    @Test
    fun savedHtmlDropsEditorLinkTarget() = runTest {
        repo.openPage("P1")
        repo.saveTabEdit("P1", "T1", """<p><a href="https://x.test" target="_blank">x</a></p>""")
        assertEquals("""<p><a href="https://x.test">x</a></p>""", repo.tabHtml("P1", "T1"))
    }

    @Test
    fun editTypedDuringSyncIsKept() = runTest {
        repo.openPage("P1")
        repo.saveTabEdit("P1", "T1", "<p>first</p>")
        remote.duringPut = { repo.saveTabEdit("P1", "T1", "<p>first and more</p>") }
        sync.syncAll()
        assertEquals("<p>first and more</p>", repo.tabHtml("P1", "T1"))
        val left = db.outbox().edit("P1")!!
        assertEquals(setOf("T1"), left.editedKeys)
        assertEquals(remote.pages["P1"]!!.updatedAt, left.baseUpdatedAt)
        sync.syncAll()
        assertTrue(remote.posts.isEmpty())
        assertEquals("<p>first and more</p>", remote.pages["P1"]!!.tabs[0].content)
        assertNull(db.outbox().edit("P1"))
    }
}
