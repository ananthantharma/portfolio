package org.ananthan.notes.files

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.ananthan.notes.api.DriveFolder
import org.ananthan.notes.api.DraftTask
import org.ananthan.notes.api.TaskDto
import org.ananthan.notes.data.FakeFiles
import org.ananthan.notes.data.FakeTasks
import org.ananthan.notes.data.NotesDb
import org.ananthan.notes.data.IdAlias
import org.ananthan.notes.tasks.TaskSync
import org.ananthan.notes.tasks.TasksRepository
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.nio.file.Files

@RunWith(RobolectricTestRunner::class)
class FilesRepositoryTest {
    private lateinit var db: NotesDb
    private val remoteTasks = FakeTasks()
    private val remote = FakeFiles(remoteTasks)
    private val dir = Files.createTempDirectory("uploads").toFile()
    private lateinit var files: FilesRepository
    private lateinit var tasks: TasksRepository
    private val bytes = ByteArray(10) { it.toByte() }

    @Before fun setUp() {
        db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext<Context>(), NotesDb::class.java).allowMainThreadQueries().build()
        files = FilesRepository(db, remote, dir, pieceSize = 4)
        tasks = TasksRepository(db, remoteTasks)
        remoteTasks.tasks["T1"] = TaskDto("T1", "Pay invoice")
    }
    @After fun tearDown() = db.close()

    private suspend fun queueOnT1(name: String = "scan.pdf") = files.queue(FileTarget.Task, "T1", name, "application/pdf", bytes.inputStream())

    @Test fun queuedFileIsKeptOnThePhoneAndShownAsWaiting() = runTest {
        tasks.refresh()
        val p = queueOnT1()
        assertArrayEquals(bytes, java.io.File(p.path).readBytes())
        assertEquals(listOf("scan.pdf"), files.pending(FileTarget.Task, "T1").first().map { it.name })
    }

    @Test fun syncSendsInPiecesThenPutsTheFileOnTheTask() = runTest {
        tasks.refresh()
        val p = queueOnT1()
        val r = files.syncAll()
        assertEquals(1, r.sent)
        assertEquals(listOf(0L to 4, 4L to 4, 8L to 2), remote.pieces)
        assertEquals(DriveFolder.Tasks, remote.starts.single().second)
        assertArrayEquals(bytes, remote.drive.values.single())
        assertEquals(listOf("scan.pdf"), db.tasks().get("T1")!!.files.map { it.name })
        assertTrue(files.pending(FileTarget.Task, "T1").first().isEmpty())
        assertFalse(java.io.File(p.path).exists())
    }

    @Test fun offlineKeepsTheFileWaitingWithoutAnError() = runTest {
        tasks.refresh(); queueOnT1()
        remote.offline = true
        assertTrue(files.syncAll().offline)
        val left = files.pending(FileTarget.Task, "T1").first().single()
        assertFalse(left.failed)
        remote.offline = false
        assertEquals(1, files.syncAll().sent)
    }

    @Test fun driveNotConnectedIsShownOnTheFile() = runTest {
        tasks.refresh(); queueOnT1()
        remote.driveOff = true
        files.syncAll()
        val left = files.pending(FileTarget.Task, "T1").first().single()
        assertTrue(left.failed)
        assertTrue(left.error!!.contains("Google Drive"))
        remote.driveOff = false
        files.retry(left.id)
        assertEquals(1, files.syncAll().sent)
    }

    @Test fun fileOnATaskMadeOfflineWaitsForTheTaskThenFollowsIt() = runTest {
        val local = tasks.addTask(DraftTask("Call the bank"), null)
        files.queue(FileTarget.Task, local, "letter.pdf", "application/pdf", bytes.inputStream())
        assertEquals(0, files.syncAll().sent) // task isn't on the website yet
        assertTrue(remote.starts.isEmpty())
        TaskSync(db, remoteTasks) {}.syncAll()
        val serverId = remoteTasks.tasks.keys.last()
        assertEquals(1, files.syncAll().sent)
        assertEquals(listOf("letter.pdf"), db.tasks().get(serverId)!!.files.map { it.name })
    }

    @Test fun fileOnAPageMadeOfflineUsesItsWebsiteIdOnceSent() = runTest {
        files.queue(FileTarget.Page, "local-p", "plan.docx", "application/msword", bytes.inputStream())
        assertEquals(0, files.syncAll().sent)
        db.outbox().upsertAlias(IdAlias("local-p", "P9"))
        assertEquals(1, files.syncAll().sent)
        assertEquals(DriveFolder.Pages, remote.starts.single().second)
        assertEquals(listOf("plan.docx"), files.pageFiles("P9").map { it.filename })
    }

    @Test fun tooBigIsRefusedBeforeCopying() = runTest {
        val small = FilesRepository(db, remote, dir, pieceSize = 4, maxBytes = 5)
        try { small.queue(FileTarget.Task, "T1", "big.bin", "application/octet-stream", bytes.inputStream()); fail() } catch (_: FileTooBigException) {}
        assertTrue(dir.listFiles().orEmpty().isEmpty())
    }

    @Test fun cancelDeletesTheWaitingCopy() = runTest {
        tasks.refresh()
        val p = queueOnT1()
        files.cancel(p.id)
        assertFalse(java.io.File(p.path).exists())
        assertTrue(files.pending(FileTarget.Task, "T1").first().isEmpty())
    }

    @Test fun removingAFileUpdatesTheTask() = runTest {
        tasks.refresh(); queueOnT1(); files.syncAll()
        val f = db.tasks().get("T1")!!.files.single()
        files.removeTaskFile("T1", f.id)
        assertTrue(db.tasks().get("T1")!!.files.isEmpty())
        assertNotNull(remoteTasks.tasks["T1"])
    }

    @Test fun refreshKeepsTaskFiles() = runTest {
        tasks.refresh(); queueOnT1(); files.syncAll()
        tasks.refresh()
        assertEquals(1, db.tasks().get("T1")!!.files.size)
    }
}
