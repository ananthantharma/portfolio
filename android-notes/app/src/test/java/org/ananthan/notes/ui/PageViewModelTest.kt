package org.ananthan.notes.ui

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.ananthan.notes.api.PageDto
import org.ananthan.notes.api.TabDto
import org.ananthan.notes.api.TaskDto
import org.ananthan.notes.data.FakeTasks
import org.ananthan.notes.tasks.TasksRepository
import org.ananthan.notes.ui.page.PageStatus
import org.ananthan.notes.ui.page.PageViewModel
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import kotlinx.serialization.json.JsonPrimitive

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
class PageViewModelTest {
    private val dispatcher = StandardTestDispatcher()
    private lateinit var env: TestEnv
    private lateinit var tasks: TasksRepository
    private val remoteTasks = FakeTasks()

    @Before fun setUp() {
        Dispatchers.setMain(dispatcher)
        env = TestEnv(dispatcher)
        tasks = TasksRepository(env.db, remoteTasks)
        env.remote.pages["P1"] = PageDto("P1", "Weekly sync", sectionId = "S1", updatedAt = "u1", tabs = listOf(
            TabDto("t1", "Notes", "<p>Agenda <b>one</b></p>", order = 0),
            TabDto("t2", "Budget", "<table><tr><td>a</td></tr></table>", order = 1),
        ))
    }
    @After fun tearDown() { env.db.close(); Dispatchers.resetMain() }

    private val remoteFiles = org.ananthan.notes.data.FakeFiles(remoteTasks)
    private val files by lazy { org.ananthan.notes.files.FilesRepository(env.db, remoteFiles, java.nio.file.Files.createTempDirectory("pf").toFile(), io = dispatcher) }
    private fun vm(id: String = "P1") = PageViewModel(id, env.repo, tasks, env.session, env.online, env.requestSync, files)

    @Test fun opensWithTabsAndRemembersItWasOpened() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        val ui = vm.state.value
        assertEquals(PageStatus.Ready, ui.status)
        assertEquals("Weekly sync", ui.title)
        assertEquals(listOf("Notes", "Budget"), ui.tabs.map { it.title })
        assertTrue(ui.tabs[0].html.contains("Agenda"))
        assertNotNull(env.db.pages().get("P1")!!.lastOpenedAt)
    }

    @Test fun pencilOnlyWhereThePhoneCanEditSafely() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        assertEquals(listOf(true, false), vm.state.value.tabs.map { it.editable }) // a table is left to the website
    }

    @Test fun offlineShowsThePhoneCopy() = runTest(dispatcher) {
        vm(); advanceUntilIdle()
        env.remote.offline = true
        val again = vm(); advanceUntilIdle()
        assertEquals(PageStatus.Ready, again.state.value.status)
        assertTrue(again.state.value.offline)
        assertEquals(2, again.state.value.tabs.size)
    }

    @Test fun neverDownloadedAndOfflineSaysSo() = runTest(dispatcher) {
        env.remote.offline = true
        val vm = vm(); advanceUntilIdle()
        assertEquals(PageStatus.NotOnPhone, vm.state.value.status)
    }

    @Test fun goneFromTheWebsite() = runTest(dispatcher) {
        val vm = vm("NOPE"); advanceUntilIdle()
        assertEquals(PageStatus.Gone, vm.state.value.status)
    }

    @Test fun starAndFlagWorkOfflineAndSyncLater() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        env.remote.offline = true
        val before = env.syncRequests
        vm.toggleStar(); vm.toggleFlag(); advanceUntilIdle()
        assertTrue(vm.state.value.starred)
        assertTrue(vm.state.value.flagged)
        assertEquals(mapOf("isStarred" to true, "isFlagged" to true), env.db.outbox().edit("P1")!!.fields)
        assertTrue(env.syncRequests > before)
        vm.toggleStar(); advanceUntilIdle()
        assertFalse(vm.state.value.starred)
        assertEquals(false, env.db.outbox().edit("P1")!!.fields["isStarred"])
    }

    @Test fun showsTasksLinkedToThePage() = runTest(dispatcher) {
        remoteTasks.tasks["T1"] = TaskDto("T1", "Send agenda", sourcePageId = JsonPrimitive("P1"))
        remoteTasks.tasks["T2"] = TaskDto("T2", "Unrelated")
        tasks.refresh()
        val vm = vm(); advanceUntilIdle()
        assertEquals(listOf("Send agenda"), vm.state.value.tasks.map { it.title })
    }

    @Test fun tickingALinkedTaskQueuesIt() = runTest(dispatcher) {
        remoteTasks.tasks["T1"] = TaskDto("T1", "Send agenda", sourcePageId = JsonPrimitive("P1"))
        tasks.refresh()
        val vm = vm(); advanceUntilIdle()
        val before = env.syncRequests
        vm.setTaskDone("T1", true); advanceUntilIdle()
        assertTrue(vm.state.value.tasks.single().done)
        assertTrue(env.syncRequests > before)
    }

    @Test fun pageFilesShowAndNewOnesUploadBySync() = runTest(dispatcher) {
        remoteFiles.pageFiles["P1"] = mutableListOf(org.ananthan.notes.api.PageFileDto("N1", "plan.docx", size = 2048, storageType = "drive", webViewLink = "https://drive.google.com/file/d/F9/view"))
        val vm = vm(); advanceUntilIdle()
        assertEquals(listOf("plan.docx"), vm.state.value.files.map { it.filename })
        vm.attach("scan.pdf", "application/pdf") { byteArrayOf(1, 2, 3).inputStream() }; advanceUntilIdle()
        assertEquals(listOf("scan.pdf"), vm.state.value.uploads.map { it.name })
        files.syncAll(); advanceUntilIdle()
        assertTrue(vm.state.value.uploads.isEmpty())
        assertEquals(listOf("scan.pdf", "plan.docx"), vm.state.value.files.map { it.filename }) // list reloads once sent
        vm.removeFile("N1"); advanceUntilIdle()
        assertEquals(listOf("scan.pdf"), vm.state.value.files.map { it.filename })
    }

    @Test fun pageFilesOfflineSaySo() = runTest(dispatcher) {
        vm(); advanceUntilIdle()
        remoteFiles.offline = true; env.remote.offline = true
        val vm = vm(); advanceUntilIdle()
        assertTrue(vm.state.value.filesOffline)
    }
}
