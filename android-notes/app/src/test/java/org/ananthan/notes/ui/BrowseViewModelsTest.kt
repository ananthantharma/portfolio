package org.ananthan.notes.ui

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.ananthan.notes.api.NotebookDto
import org.ananthan.notes.api.PageDto
import org.ananthan.notes.api.SectionDto
import org.ananthan.notes.auth.SessionState
import org.ananthan.notes.ui.home.HomeViewModel
import org.ananthan.notes.ui.notebook.NotebookViewModel
import org.ananthan.notes.ui.search.SearchViewModel
import org.ananthan.notes.ui.section.SectionViewModel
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
class BrowseViewModelsTest {
    private val dispatcher = StandardTestDispatcher()
    private lateinit var env: TestEnv

    @Before
    fun setUp() {
        Dispatchers.setMain(dispatcher)
        env = TestEnv(dispatcher)
        env.remote.notebooks += NotebookDto("N1", "Work", order = 0)
        env.remote.sections += SectionDto("S1", "Meetings", categoryId = "N1")
        env.remote.pages["P1"] = PageDto("P1", "Weekly sync", sectionId = "S1", updatedAt = "u1", isStarred = true)
        env.remote.pages["P2"] = PageDto("P2", "Budget ideas", categoryId = "N1", updatedAt = "u2")
    }

    @After
    fun tearDown() {
        env.db.close()
        Dispatchers.resetMain()
    }

    @Test
    fun homeShowsLocalThenRefreshed() = runTest(dispatcher) {
        env.repo.refreshNotebooks()
        env.remote.notebooks += NotebookDto("N2", "Personal", order = 1)
        val vm = HomeViewModel(env.repo, env.session, env.online, env.requestSync)
        advanceUntilIdle()
        assertEquals(listOf("Work", "Personal"), vm.state.value.notebooks.map { it.name })
        assertTrue(vm.state.value.loaded)
        assertFalse(vm.state.value.offline)
    }

    @Test
    fun refreshFailureOfflineKeepsLocalRows() = runTest(dispatcher) {
        env.repo.refreshNotebooks()
        env.remote.offline = true
        val vm = HomeViewModel(env.repo, env.session, env.online, env.requestSync)
        advanceUntilIdle()
        assertEquals(listOf("Work"), vm.state.value.notebooks.map { it.name })
        assertTrue(vm.state.value.offline)
    }

    @Test
    fun refreshWhileSignedOutMarksSessionExpired() = runTest(dispatcher) {
        env.session.save("c=1", "me@example.test")
        env.remote.signedOut = true
        val vm = HomeViewModel(env.repo, env.session, env.online, env.requestSync)
        advanceUntilIdle()
        assertEquals(SessionState.Expired, vm.state.value.session)
    }

    @Test
    fun homeAsksForSyncOnOpen() = runTest(dispatcher) {
        HomeViewModel(env.repo, env.session, env.online, env.requestSync)
        advanceUntilIdle()
        assertEquals(1, env.syncRequests)
    }

    @Test
    fun notebookShowsSectionsAndRootPages() = runTest(dispatcher) {
        env.repo.refreshNotebooks()
        val vm = NotebookViewModel("N1", env.repo, env.session, env.online)
        advanceUntilIdle()
        assertEquals("Work", vm.state.value.notebook?.name)
        assertEquals(listOf("Meetings"), vm.state.value.sections.map { it.name })
        assertEquals(listOf("Budget ideas"), vm.state.value.pages.map { it.title })
    }

    @Test
    fun sectionShowsPages() = runTest(dispatcher) {
        env.repo.refreshNotebook("N1")
        val vm = SectionViewModel("S1", env.repo, env.session, env.online)
        advanceUntilIdle()
        assertEquals("Meetings", vm.state.value.section?.name)
        assertEquals(listOf("Weekly sync"), vm.state.value.pages.map { it.title })
    }

    @Test
    fun searchDebouncesFastTyping() = runTest(dispatcher) {
        val vm = SearchViewModel(env.repo, env.online)
        vm.onQuery("b"); advanceTimeBy(100)
        vm.onQuery("bu"); advanceTimeBy(100)
        vm.onQuery("bud"); advanceTimeBy(100)
        vm.onQuery("budget"); advanceTimeBy(400); advanceUntilIdle()
        assertEquals(listOf("budget"), env.remote.searches)
        assertEquals(listOf("Budget ideas"), vm.state.value.results.map { it.title })
    }

    @Test
    fun searchOfflineUsesPhoneCopies() = runTest(dispatcher) {
        env.repo.openPage("P2")
        env.online.value = false
        val vm = SearchViewModel(env.repo, env.online)
        vm.onQuery("budget"); advanceTimeBy(400); advanceUntilIdle()
        assertTrue(env.remote.searches.isEmpty())
        assertEquals(listOf("Budget ideas"), vm.state.value.results.map { it.title })
        assertTrue(vm.state.value.offlineResults)
    }

    @Test
    fun searchFallsBackToPhoneWhenWebsiteUnreachable() = runTest(dispatcher) {
        env.repo.openPage("P2")
        env.remote.offline = true
        val vm = SearchViewModel(env.repo, env.online)
        vm.onQuery("budget"); advanceTimeBy(400); advanceUntilIdle()
        assertEquals(listOf("Budget ideas"), vm.state.value.results.map { it.title })
        assertTrue(vm.state.value.offlineResults)
    }

    @Test
    fun blankSearchClearsResults() = runTest(dispatcher) {
        val vm = SearchViewModel(env.repo, env.online)
        vm.onQuery("budget"); advanceTimeBy(400); advanceUntilIdle()
        vm.onQuery("  "); advanceTimeBy(400); advanceUntilIdle()
        assertTrue(vm.state.value.results.isEmpty())
    }
}
