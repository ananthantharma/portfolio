package org.ananthan.notes.tasks

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.ananthan.notes.api.DraftTask
import org.ananthan.notes.data.FakeFiles
import org.ananthan.notes.data.FakeTasks
import org.ananthan.notes.files.FileTarget
import org.ananthan.notes.files.FilesRepository
import org.ananthan.notes.ui.TestEnv
import org.ananthan.notes.ui.tasks.CapturedImage
import org.ananthan.notes.ui.tasks.TaskViewPrefs
import org.ananthan.notes.ui.tasks.TasksViewModel
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.io.IOException
import java.nio.file.Files
import java.time.LocalDate
import java.util.Base64

/** Turning pasted text or a screenshot into a task with Gemini. */
@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
class CaptureTest {
    private val dispatcher = StandardTestDispatcher()
    private lateinit var env: TestEnv
    private val remoteTasks = FakeTasks()
    private val remoteFiles = FakeFiles(remoteTasks)
    private lateinit var repo: TasksRepository
    private lateinit var files: FilesRepository
    private val shot = CapturedImage(byteArrayOf(1, 2, 3), "image/jpeg", "Screenshot.jpg")

    @Before fun setUp() {
        Dispatchers.setMain(dispatcher)
        env = TestEnv(dispatcher)
        repo = TasksRepository(env.db, remoteTasks)
        files = FilesRepository(env.db, remoteFiles, Files.createTempDirectory("up").toFile(), io = dispatcher)
        remoteFiles.captureReply = DraftTask("Follow Up: Sarah to send the SOW", "Waiting on it", "High", "2026-12-24", listOf("Get SOW"))
    }
    @After fun tearDown() { env.db.close(); Dispatchers.resetMain() }

    private fun vm() = TasksViewModel(repo, env.session, env.online, env.requestSync, TaskViewPrefs(env.prefs), files) { LocalDate.parse("2026-12-22") }

    @Test fun pastedTextBecomesATaskToReview() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        vm.capture("Hi Ananthan, could you send me the SOW?", null)
        advanceUntilIdle()
        val r = vm.state.value.review!!
        assertEquals("Follow Up: Sarah to send the SOW", r.drafts.single().title)
        assertEquals(listOf("Get SOW"), r.drafts.single().subtasks)
        assertEquals("Hi Ananthan, could you send me the SOW?", remoteFiles.captures.single().first)
        assertNull(remoteFiles.captures.single().second)
    }

    @Test fun screenshotIsSentAndKeptOnTheTask() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        vm.capture("", shot); advanceUntilIdle()
        assertEquals(Base64.getEncoder().encodeToString(shot.bytes), remoteFiles.captures.single().second)
        assertEquals("image/jpeg", remoteFiles.captures.single().third)
        assertTrue(vm.state.value.review!!.attachImage)
        vm.saveDrafts(); advanceUntilIdle()
        val task = env.db.tasks().all().first().single { it.title.startsWith("Follow Up") }
        assertEquals("High", task.priority)
        assertEquals(listOf("Screenshot.jpg"), files.pending(FileTarget.Task, task.id).first().map { it.name })
        assertTrue(env.syncRequests > 0)
    }

    @Test fun screenshotNotKeptWhenUnticked() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        vm.capture("", shot); advanceUntilIdle()
        vm.setAttachImage(false)
        vm.saveDrafts(); advanceUntilIdle()
        assertTrue(env.db.files().all().isEmpty())
    }

    @Test fun offlineTextStillMakesAPlainTask() = runTest(dispatcher) {
        remoteFiles.offline = true
        val vm = vm(); advanceUntilIdle()
        vm.capture("pay the plumber invoice", null); advanceUntilIdle()
        val d = vm.state.value.review!!.drafts.single()
        assertEquals("Pay the plumber invoice", d.title)
        assertEquals(false, d.fromGemini)
    }

    @Test fun offlineScreenshotAloneSaysWhy() = runTest(dispatcher) {
        remoteFiles.captureFails = IOException("offline")
        val vm = vm(); advanceUntilIdle()
        vm.capture("", shot); advanceUntilIdle()
        assertNull(vm.state.value.review)
        assertNotNull(vm.state.value.notice)
        vm.noticeShown(); advanceUntilIdle()
        assertNull(vm.state.value.notice)
    }

    @Test fun attachingAFileQueuesItAndAsksForSync() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        val before = env.syncRequests
        vm.attach("T9", "scan.pdf", "application/pdf") { byteArrayOf(1, 2).inputStream() }
        advanceUntilIdle()
        assertEquals(listOf("scan.pdf"), vm.uploads.value.map { it.name })
        assertTrue(env.syncRequests > before)
        vm.cancelUpload(vm.uploads.value.single().id); advanceUntilIdle()
        assertTrue(vm.uploads.value.isEmpty())
    }

    @Test fun fileTooBigSaysSo() = runTest(dispatcher) {
        val small = FilesRepository(env.db, remoteFiles, Files.createTempDirectory("up").toFile(), maxBytes = 1, io = dispatcher)
        val vm = TasksViewModel(repo, env.session, env.online, env.requestSync, TaskViewPrefs(env.prefs), small) { LocalDate.parse("2026-12-22") }
        advanceUntilIdle()
        vm.attach("T9", "big.pdf", "application/pdf") { byteArrayOf(1, 2, 3).inputStream() }; advanceUntilIdle()
        assertTrue(vm.state.value.notice!!.contains("1 MB") || vm.state.value.notice!!.contains("too big"))
    }

    @Test fun offlinePhotoWithAFallbackTitleStillBecomesATask() = runTest(dispatcher) {
        remoteFiles.offline = true
        val vm = vm(); advanceUntilIdle()
        vm.capture("", CapturedImage(byteArrayOf(1, 2), "image/jpeg", "Photo.jpg"), fallbackTitle = "Photo from 23 Dec"); advanceUntilIdle()
        val r = vm.state.value.review!!
        assertEquals("Photo from 23 Dec", r.drafts.single().title)
        assertTrue(r.attachImage)
    }
}
