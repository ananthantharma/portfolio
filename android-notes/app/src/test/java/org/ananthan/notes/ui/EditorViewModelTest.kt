package org.ananthan.notes.ui

import androidx.lifecycle.ViewModelStore
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.ananthan.notes.api.PageDto
import org.ananthan.notes.api.TabDto
import org.ananthan.notes.ui.editor.EditorViewModel
import org.ananthan.notes.ui.editor.SaveState
import org.ananthan.notes.ui.newpage.NewPageViewModel
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
class EditorViewModelTest {
    private val dispatcher = StandardTestDispatcher()
    private lateinit var env: TestEnv

    @Before fun setUp() {
        Dispatchers.setMain(dispatcher)
        env = TestEnv(dispatcher)
        env.remote.pages["P1"] = PageDto("P1", "Weekly sync", sectionId = "S1", updatedAt = "u1", tabs = listOf(
            TabDto("t1", "Notes", "<p>Agenda</p>", order = 0),
            TabDto("t2", "Budget", "<table><tr><td>a</td></tr></table>", order = 1),
        ))
    }
    @After fun tearDown() { env.db.close(); Dispatchers.resetMain() }

    private suspend fun opened() { env.repo.openPage("P1") }
    private fun vm(key: String = "t1") = EditorViewModel("P1", key, env.repo, env.requestSync, CoroutineScope(dispatcher))

    @Test fun opensWithTheTabsText() = runTest(dispatcher) {
        opened(); val vm = vm(); advanceUntilIdle()
        val ui = vm.state.value
        assertEquals("<p>Agenda</p>", ui.html)
        assertEquals("Weekly sync", ui.pageTitle)
        assertEquals("Notes", ui.tabTitle)
        assertTrue(ui.editable)
    }

    @Test fun savesOnceAfterTypingPausesForASecond() = runTest(dispatcher) {
        opened(); val vm = vm(); advanceUntilIdle()
        vm.baseline("<p>Agenda</p>")
        vm.changed("<p>Agenda a</p>"); advanceTimeBy(500)
        vm.changed("<p>Agenda ab</p>"); advanceTimeBy(999)
        assertEquals("<p>Agenda</p>", env.repo.tabHtml("P1", "t1"))
        assertEquals(SaveState.Unsaved, vm.state.value.save)
        advanceTimeBy(2); advanceUntilIdle()
        assertEquals("<p>Agenda ab</p>", env.repo.tabHtml("P1", "t1"))
        assertEquals(1, env.repo.pendingCount().first())
        assertEquals(1, env.syncRequests)
        assertEquals(SaveState.Saved, vm.state.value.save)
    }

    @Test fun leavingEditorFlushesDraft() = runTest(dispatcher) {
        opened(); val vm = vm(); advanceUntilIdle()
        vm.baseline("<p>Agenda</p>")
        vm.changed("<p>Agenda, then left</p>"); advanceTimeBy(100)
        ViewModelStore().apply { put("e", vm) }.clear()
        advanceUntilIdle()
        assertEquals("<p>Agenda, then left</p>", env.repo.tabHtml("P1", "t1"))
    }

    @Test fun openingWithoutTypingSavesNothing() = runTest(dispatcher) {
        opened(); val vm = vm(); advanceUntilIdle()
        vm.baseline("<p>Agenda</p>") // the editor's own copy of the text, before any typing
        vm.changed("<p>Agenda</p>")
        ViewModelStore().apply { put("e", vm) }.clear(); advanceUntilIdle()
        assertEquals(0, env.repo.pendingCount().first())
        assertEquals(0, env.syncRequests)
    }

    @Test fun aTabWithATableOpensInTheFullEditorAndSaves() = runTest(dispatcher) {
        opened(); val vm = vm("t2"); advanceUntilIdle()
        assertTrue(vm.state.value.editable)
        assertTrue(vm.state.value.rich)
        vm.baseline("<table><tbody><tr><td>a</td></tr></tbody></table>")
        vm.changed("<table><tbody><tr><td>a and b</td></tr></tbody></table><div>after</div>"); advanceTimeBy(1001); advanceUntilIdle()
        assertEquals("<table><tbody><tr><td>a and b</td></tr></tbody></table><p>after</p>", env.repo.tabHtml("P1", "t2"))
        assertEquals(1, env.repo.pendingCount().first())
    }

    @Test fun simpleTabsKeepTheSimpleEditor() = runTest(dispatcher) {
        opened(); val vm = vm("t1"); advanceUntilIdle()
        assertFalse(vm.state.value.rich)
    }

    @Test fun newPageIsMadeOnThePhoneInItsSection() = runTest(dispatcher) {
        val vm = NewPageViewModel(env.repo, "S1", null, env.requestSync)
        var made: String? = null
        vm.create("  Trip ideas  ") { made = it }; advanceUntilIdle()
        val page = env.db.pages().get(made!!)!!
        assertEquals("Trip ideas", page.title)
        assertEquals("S1", page.sectionId)
        assertTrue(made!!.startsWith("local-"))
    }

    @Test fun typingAfterTheNewPageReachedTheWebsiteFollowsIt() = runTest(dispatcher) {
        val id = env.repo.createPage("Trip ideas", "S1", null, "")
        val vm = EditorViewModel(id, org.ananthan.notes.data.DEFAULT_TAB, env.repo, env.requestSync, CoroutineScope(dispatcher)); advanceUntilIdle()
        vm.baseline("<p></p>")
        org.ananthan.notes.sync.SyncEngine(env.db, env.files, env.remote, env.repo) {}.syncAll() // sent while the editor is open
        val serverId = env.db.outbox().alias(id)!!
        vm.changed("<p>Lisbon in May</p>"); advanceTimeBy(1001); advanceUntilIdle()
        val tab = env.db.pages().getWithTabs(serverId)!!.tabs.single()
        assertEquals("<p>Lisbon in May</p>", env.repo.tabHtml(serverId, tab.key))
        assertEquals(setOf(tab.key), env.db.outbox().edit(serverId)!!.editedKeys)
    }

    @Test fun pageScreenMovesToTheWebsiteIdOnceSynced() = runTest(dispatcher) {
        val id = env.repo.createPage("Trip ideas", "S1", null, "<p>x</p>")
        val tasks = org.ananthan.notes.tasks.TasksRepository(env.db, org.ananthan.notes.data.FakeTasks())
        val page = org.ananthan.notes.ui.page.PageViewModel(id, env.repo, tasks, env.session, env.online, env.requestSync); advanceUntilIdle()
        assertEquals(org.ananthan.notes.ui.page.PageStatus.Ready, page.state.value.status)
        org.ananthan.notes.sync.SyncEngine(env.db, env.files, env.remote, env.repo) {}.syncAll(); advanceUntilIdle()
        assertEquals(env.db.outbox().alias(id), page.state.value.movedTo)
    }

    @Test fun newPageWithoutTitleIsUntitledAndLongTitlesFit() = runTest(dispatcher) {
        val vm = NewPageViewModel(env.repo, null, "N1", env.requestSync)
        var a: String? = null; var b: String? = null
        vm.create("   ") { a = it }; vm.create("x".repeat(150)) { b = it }; advanceUntilIdle()
        assertEquals("Untitled", env.db.pages().get(a!!)!!.title)
        assertEquals(100, env.db.pages().get(b!!)!!.title.length)
    }
}
