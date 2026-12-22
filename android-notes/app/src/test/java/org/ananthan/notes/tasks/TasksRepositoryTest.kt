package org.ananthan.notes.tasks

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.ananthan.notes.api.DraftTask
import org.ananthan.notes.api.SubtaskDto
import org.ananthan.notes.api.TaskDto
import org.ananthan.notes.data.FakeTasks
import org.ananthan.notes.data.IdAlias
import org.ananthan.notes.data.NotesDb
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
import java.io.IOException

@RunWith(RobolectricTestRunner::class)
class TasksRepositoryTest {
    private lateinit var db: NotesDb
    private lateinit var remote: FakeTasks
    private lateinit var repo: TasksRepository
    private lateinit var sync: TaskSync
    private var expired = 0

    @Before
    fun setUp() {
        db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext<Context>(), NotesDb::class.java).allowMainThreadQueries().build()
        remote = FakeTasks()
        repo = TasksRepository(db, remote) { 1_766_400_000_000 }
        sync = TaskSync(db, remote) { expired++ }
        remote.tasks["T1"] = TaskDto("T1", "Send revised SOW", "High", "2026-12-23T00:00:00.000Z",
            subtasks = listOf(SubtaskDto("s1", "Draft", true), SubtaskDto("s2", "Review", false)),
            sourcePageId = JsonObject(mapOf("_id" to JsonPrimitive("P1"), "title" to JsonPrimitive("Weekly sync"))), tabName = "Actions", updatedAt = "u1")
        remote.tasks["T2"] = TaskDto("T2", "Buy milk", updatedAt = "u2")
    }

    @After fun tearDown() = db.close()

    @Test
    fun refreshStoresTasksWithTheirPageAndChecklist() = runTest {
        repo.refresh()
        val t = db.tasks().get("T1")!!
        assertEquals("P1", t.sourcePageId)
        assertEquals("Weekly sync", t.sourcePageTitle)
        assertEquals("2026-12-23", t.dueDay)
        assertEquals(listOf("Draft" to true, "Review" to false), t.subtasks.map { it.title to it.done })
        assertEquals(listOf("T1"), repo.forPage("P1").first().map { it.id })
    }

    @Test
    fun tickIsInstantAndSurvivesARefreshBeforeSync() = runTest {
        repo.refresh()
        repo.setDone("T2", true)
        assertTrue(db.tasks().get("T2")!!.done)
        repo.refresh()
        assertTrue("pending tick kept", db.tasks().get("T2")!!.done)
        assertEquals(1, repo.pendingCount().first())
    }

    @Test
    fun doneIsSentAsTheOnlyChange() = runTest {
        repo.refresh()
        repo.setDone("T2", true)
        sync.syncAll()
        assertEquals(listOf("T2" to org.ananthan.notes.api.TaskChanges(isCompleted = true)), remote.puts)
        assertTrue(remote.tasks["T2"]!!.done)
        assertEquals(0, repo.pendingCount().first())
    }

    @Test
    fun checklistTickKeepsItemsAddedOnTheWebsite() = runTest {
        repo.refresh()
        val review = db.tasks().get("T1")!!.subtasks.first { it.title == "Review" }
        repo.toggleSubtask("T1", review.key, true)
        remote.tasks["T1"] = remote.tasks["T1"]!!.let { it.copy(subtasks = it.subtasks + SubtaskDto("s3", "Sign", false)) }
        sync.syncAll()
        val sent = remote.puts.single().second.subtasks!!
        assertEquals(listOf("Draft" to true, "Review" to true, "Sign" to false), sent.map { it.title to it.isCompleted })
        assertEquals(listOf("s1", "s2", "s3"), sent.map { it._id })
    }

    @Test
    fun phoneAddedChecklistItemIsSentOnceAndGetsItsId() = runTest {
        repo.refresh()
        repo.addSubtask("T2", "Oat milk")
        sync.syncAll()
        sync.syncAll()
        assertEquals(1, remote.puts.size)
        assertEquals(listOf("Oat milk"), remote.tasks["T2"]!!.subtasks.map { it.title })
        assertNotNull(db.tasks().get("T2")!!.subtasks.single().serverId)
    }

    @Test
    fun taskMadeOfflineIsSentOnceWithEverythingTypedSince() = runTest {
        val id = repo.addTask(DraftTask("Plan trip", "Book early", "Medium", "2026-12-24", listOf("Train", "Hotel")), link = null)
        assertTrue(id.startsWith("local-"))
        remote.offline = true
        assertTrue(sync.syncAll().offline)
        remote.offline = false
        repo.toggleSubtask(id, db.tasks().get(id)!!.subtasks.first().key, true)
        repo.setDone(id, true)
        sync.syncAll(); sync.syncAll()
        val post = remote.posts.single()
        assertEquals("Plan trip", post.title)
        assertEquals("2026-12-24", post.dueDate)
        assertEquals(listOf("Train" to true, "Hotel" to false), post.subtasks.map { it.title to it.isCompleted })
        assertEquals(true, post.isCompleted)
        assertTrue(remote.puts.isEmpty())
        assertNull(db.tasks().get(id))
        assertEquals("Plan trip", db.tasks().all().first().first { it.id.startsWith("W") }.title)
    }

    @Test
    fun linkToAPageMadeOnThePhoneUsesItsWebsiteId() = runTest {
        repo.addTask(DraftTask("Follow up"), link = PageLink("local-abc", "Trip notes", "default", "Trip notes"))
        db.outbox().upsertAlias(IdAlias("local-abc", "P77"))
        sync.syncAll()
        assertEquals("P77", remote.posts.single().sourcePageId)
        assertNull("a phone-only tab key is not sent", remote.posts.single().tabId)
    }

    @Test
    fun taskDeletedOnTheWebsiteIsDroppedNotStuck() = runTest {
        repo.refresh()
        repo.setDone("T2", true)
        remote.tasks.remove("T2")
        val report = sync.syncAll()
        assertEquals(0, report.failed)
        assertNull(db.tasks().get("T2"))
        assertEquals(0, repo.pendingCount().first())
    }

    @Test
    fun signedOutKeepsEveryQueuedChange() = runTest {
        repo.refresh()
        repo.setDone("T2", true)
        repo.addTask(DraftTask("New"), null)
        remote.signedOut = true
        assertTrue(sync.syncAll().authExpired)
        assertEquals(1, expired)
        assertEquals(2, repo.pendingCount().first())
    }

    @Test
    fun refreshDropsTasksGoneFromTheWebsiteButKeepsPhoneOnes() = runTest {
        repo.refresh()
        val local = repo.addTask(DraftTask("Mine"), null)
        remote.tasks.remove("T1")
        repo.refresh()
        assertNull(db.tasks().get("T1"))
        assertNotNull(db.tasks().get(local))
    }

    @Test
    fun editChangesOnlyEditedFields() = runTest {
        repo.refresh()
        repo.edit("T2", title = "Buy oat milk", notes = "", priority = "Low", dueDay = "2026-12-30")
        sync.syncAll()
        val c = remote.puts.single().second
        assertEquals("Buy oat milk", c.title)
        assertEquals("Low", c.priority)
        assertEquals("2026-12-30", c.dueDate)
        assertNull(c.isCompleted)
        assertNull(c.subtasks)
    }

    @Test
    fun spokenTasksAreProposedWithTodayAndZone() = runTest {
        remote.voiceReply = listOf(DraftTask("Call plumber"))
        val drafts = repo.proposeFromSpeech("call the plumber", "2026-12-22", "Asia/Colombo")
        assertEquals(listOf("Call plumber"), drafts.getOrThrow().map { it.title })
        assertEquals(Triple("call the plumber", "2026-12-22", "Asia/Colombo"), remote.voiceCalls.single())
    }

    @Test
    fun spokenTasksOfflineFallBackToOnePlainTask() = runTest {
        remote.offline = true
        val drafts = repo.proposeFromSpeech("  call the plumber about the leak  ", "2026-12-22", "UTC").getOrThrow()
        assertEquals(listOf("Call the plumber about the leak"), drafts.map { it.title })
        assertFalse(drafts.single().fromGemini)
    }
}
