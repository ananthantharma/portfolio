package org.ananthan.notes.tasks

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.ananthan.notes.api.DraftTask
import org.ananthan.notes.api.TaskDto
import org.ananthan.notes.api.TaskGroupDto
import org.ananthan.notes.data.FakeTasks
import org.ananthan.notes.ui.TestEnv
import org.ananthan.notes.ui.tasks.TaskViewPrefs
import org.ananthan.notes.ui.tasks.TasksViewModel
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.time.LocalDate

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
class TasksViewModelTest {
    private val dispatcher = StandardTestDispatcher()
    private lateinit var env: TestEnv
    private lateinit var remote: FakeTasks
    private lateinit var repo: TasksRepository
    private val today = LocalDate.parse("2026-12-22")

    @Before
    fun setUp() {
        Dispatchers.setMain(dispatcher)
        env = TestEnv(dispatcher)
        remote = FakeTasks()
        repo = TasksRepository(env.db, remote)
        remote.tasks["T1"] = TaskDto("T1", "Pay rent", "High", "2026-12-20T00:00:00.000Z")
        remote.tasks["T2"] = TaskDto("T2", "Call mum", dueDate = "2026-12-22T00:00:00.000Z", taskGroupId = "G1")
        remote.groups += TaskGroupDto("G1", "Home")
    }

    @After fun tearDown() { env.db.close(); Dispatchers.resetMain() }

    private fun vm() = TasksViewModel(repo, env.session, env.online, env.requestSync, TaskViewPrefs(env.prefs)) { today }

    @Test
    fun opensWithTasksUnderTheirGroups() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        assertEquals(listOf("Home", "No group"), vm.state.value.lanes.map { it.title })
        assertEquals(1, vm.state.value.openToday)
        assertEquals(1, vm.state.value.overdue)
        assertTrue(vm.state.value.loaded)
    }

    @Test
    fun theFilterIsRememberedAfterTheAppCloses() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        vm.setShown(setOf("g:G1")); advanceUntilIdle()
        assertEquals(listOf("Home"), vm.state.value.lanes.map { it.title })
        assertEquals(0, vm.state.value.overdue) // counts follow the filter
        val again = vm(); advanceUntilIdle()
        assertEquals(setOf("g:G1"), again.state.value.shown)
        assertEquals(listOf("Home"), again.state.value.lanes.map { it.title })
        assertEquals(listOf("g:G1", "none"), again.state.value.options.map { it.key })
    }

    @Test
    fun foldedGroupsStayFoldedAndDoneStartsFolded() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        assertEquals(setOf("done"), vm.state.value.collapsed)
        vm.toggleCollapsed("g:G1"); advanceUntilIdle()
        assertEquals(setOf("done", "g:G1"), vm().also { advanceUntilIdle() }.state.value.collapsed)
        vm.setAllCollapsed(false); advanceUntilIdle()
        assertEquals(setOf("done"), vm.state.value.collapsed) // only groups on screen open; Done has no tasks yet
        vm.setAllCollapsed(true); advanceUntilIdle()
        assertEquals(setOf("g:G1", "none", "done"), vm.state.value.collapsed)
    }

    @Test
    fun tickingAsksForASync() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        val before = env.syncRequests
        vm.setDone("T2", true); advanceUntilIdle()
        assertTrue(env.db.tasks().get("T2")!!.done)
        assertEquals(before + 1, env.syncRequests)
    }

    @Test
    fun spokenTasksAreReviewedBeforeSaving() = runTest(dispatcher) {
        remote.voiceReply = listOf(DraftTask("Call plumber", dueDate = "2026-12-23"), DraftTask("Groceries", subtasks = listOf("Milk", "Eggs")))
        val vm = vm(); advanceUntilIdle()
        vm.heard("call the plumber tomorrow and get milk and eggs"); advanceUntilIdle()
        assertEquals(listOf("Call plumber", "Groceries"), vm.state.value.review?.drafts?.map { it.title })
        assertEquals(2, env.db.tasks().list().size) // nothing saved yet
        vm.removeDraft(0)
        vm.saveDrafts(); advanceUntilIdle()
        assertEquals(null, vm.state.value.review)
        val saved = env.db.tasks().list().first { it.isLocalOnly }
        assertEquals("Groceries", saved.title)
        assertEquals(listOf("Milk", "Eggs"), saved.subtasks.map { it.title })
        assertEquals(today.toString(), remote.voiceCalls.single().second)
    }

    @Test
    fun puttingTheSheetAwayAlsoStopsAnAnswerOnItsWay() = runTest(dispatcher) {
        remote.voiceReply = listOf(DraftTask("Call plumber")); remote.voiceTakes = 5_000
        val vm = vm(); advanceUntilIdle()
        vm.heard("call the plumber"); advanceTimeBy(1_000)
        assertTrue(vm.state.value.thinking)
        vm.dismissReview(); advanceUntilIdle()
        assertFalse(vm.state.value.thinking)
        assertEquals(null, vm.state.value.review)
    }

    @Test
    fun offlineSpeechStillOffersAPlainTask() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        remote.offline = true
        vm.heard("renew passport"); advanceUntilIdle()
        val review = vm.state.value.review!!
        assertEquals(listOf("Renew passport"), review.drafts.map { it.title })
        assertFalse(review.fromGemini)
    }
}
