package org.ananthan.notes.records

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import org.ananthan.notes.data.NotesDb
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.io.IOException

/** A website list (contacts or bookmarks) in memory; creating is idempotent by clientId, like the real one. */
class FakeRecordRemote : RecordRemote {
    val docs = linkedMapOf<String, JsonObject>()
    val updates = mutableListOf<Pair<String, JsonObject>>()
    var offline = false
    var loseNextReply = false
    var creates = 0
    private var next = 0

    fun web(vararg fields: Pair<String, String>): String {
        val id = "w${++next}"
        docs[id] = JsonObject(mapOf("_id" to JsonPrimitive(id)) + fields.associate { it.first to JsonPrimitive(it.second) })
        return id
    }
    private fun net() { if (offline) throw IOException("offline") }

    override suspend fun list(): List<JsonObject> { net(); return docs.values.toList() }
    override suspend fun create(clientId: String, fields: JsonObject): String {
        net(); creates++
        val id = docs.entries.firstOrNull { it.value["clientId"]?.jsonPrimitive?.content == clientId }?.key ?: run {
            val id = "w${++next}"
            docs[id] = JsonObject(fields + mapOf("_id" to JsonPrimitive(id), "clientId" to JsonPrimitive(clientId)))
            id
        }
        if (loseNextReply) { loseNextReply = false; throw IOException("dropped") }
        return id
    }
    override suspend fun update(serverId: String, fields: JsonObject) {
        net(); updates += serverId to fields
        val d = docs[serverId] ?: throw org.ananthan.notes.api.ApiException(404, "Not found")
        docs[serverId] = JsonObject((d + fields).filterValues { it !is JsonNull })
    }
    override suspend fun delete(serverId: String) { net(); docs.remove(serverId) }
}

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
class RecordsSyncTest {
    private val dispatcher = StandardTestDispatcher()
    private val db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), NotesDb::class.java)
        .allowMainThreadQueries().setQueryCoroutineContext(dispatcher).build()
    private var clock = 1_000_000L
    private val repo = RecordsRepository(db, now = { clock })
    private val web = FakeRecordRemote()
    private val K = RecordKind.Contact
    @After fun close() = db.close()

    private suspend fun list() = repo.observe(K).first()
    private fun JsonObject.s(k: String) = this[k]?.jsonPrimitive?.content

    @Test fun websiteRecordsArrive() = runTest(dispatcher) {
        web.web("name" to "Priya Shah", "company" to "Acme")
        repo.sync(K, web)
        assertEquals("Priya Shah", list().single().fields.s("name"))
        assertTrue(list().single().synced)
    }

    @Test fun madeOnThePhoneGoesUpOnce() = runTest(dispatcher) {
        val id = repo.create(K, buildJsonObject { put("name", "Sam Lee"); put("company", "Globex") })
        assertFalse(list().single().synced)
        repo.sync(K, web); repo.sync(K, web)
        assertEquals(1, web.creates)
        val doc = web.docs.values.single()
        assertEquals("Sam Lee", doc.s("name")); assertEquals(id, doc.s("clientId"))
        assertEquals(1, list().size)
        assertTrue(list().single().synced)
    }

    @Test fun knowsWhatTheWebsiteDoesNotHaveYet() = runTest(dispatcher) {
        suspend fun waiting() = repo.pendingCount().first()
        web.web("name" to "Priya Shah", "company" to "Acme")
        repo.sync(K, web)
        assertEquals("what came from the website isn't waiting", 0, waiting())
        val id = repo.create(K, buildJsonObject { put("name", "Sam Lee"); put("company", "Globex") })
        assertEquals("new", 1, waiting())
        repo.sync(K, web)
        assertEquals("sent", 0, waiting())
        repo.update(id, buildJsonObject { put("phone", "222") })
        assertEquals("changed", 1, waiting())
        repo.sync(K, web)
        assertEquals("sent again", 0, waiting())
        repo.delete(id)
        assertEquals("deleted here, still there", 1, waiting())
        clock += 60_000
        repo.sync(K, web)
        assertEquals("deleted there too", 0, waiting())
        repo.delete(repo.create(K, buildJsonObject { put("name", "Never mind") }))
        assertEquals("made and deleted here: nothing to send", 0, waiting())
    }

    @Test fun offlineWaitsThenGoes() = runTest(dispatcher) {
        repo.create(K, buildJsonObject { put("name", "A"); put("company", "B") })
        web.offline = true
        assertTrue(repo.sync(K, web).offline)
        web.offline = false
        repo.sync(K, web)
        assertEquals(1, web.docs.size)
    }

    @Test fun aLostReplyDoesNotDouble() = runTest(dispatcher) {
        repo.create(K, buildJsonObject { put("name", "Once"); put("company", "B") })
        web.loseNextReply = true
        repo.sync(K, web); repo.sync(K, web)
        assertEquals(1, web.docs.size)
        assertEquals(1, list().size)
    }

    @Test fun onlyTheChangedFieldsAreSentSoWebsiteChangesSurvive() = runTest(dispatcher) {
        val w = web.web("name" to "Priya", "company" to "Acme", "phone" to "111")
        repo.sync(K, web)
        repo.update(list().single().id, buildJsonObject { put("phone", "222") })
        web.docs[w] = JsonObject(web.docs[w]!! + ("notes" to JsonPrimitive("from the laptop")))
        repo.sync(K, web)
        assertEquals(buildJsonObject { put("phone", "222") }, web.updates.single().second)
        val f = list().single().fields
        assertEquals("222", f.s("phone")); assertEquals("from the laptop", f.s("notes"))
    }

    @Test fun clearingAFieldSendsNull() = runTest(dispatcher) {
        web.web("name" to "Priya", "company" to "Acme", "position" to "Director")
        repo.sync(K, web)
        repo.update(list().single().id, buildJsonObject { put("position", JsonNull) })
        repo.sync(K, web)
        assertNull(web.docs.values.single()["position"])
        assertNull(list().single().fields["position"]?.takeIf { it !is JsonNull })
    }

    @Test fun aPhoneEditIsKeptWhileOffline() = runTest(dispatcher) {
        web.web("name" to "Priya", "company" to "Acme")
        repo.sync(K, web)
        repo.update(list().single().id, buildJsonObject { put("name", "Priya S.") })
        web.offline = true
        repo.sync(K, web)
        assertEquals("Priya S.", list().single().fields.s("name"))
    }

    @Test fun deletedOnTheWebsiteGoes() = runTest(dispatcher) {
        val w = web.web("name" to "Gone", "company" to "X")
        repo.sync(K, web)
        web.docs.remove(w)
        repo.sync(K, web)
        assertTrue(list().isEmpty())
    }

    @Test fun deleteWaitsForUndoThenReachesTheWebsite() = runTest(dispatcher) {
        val w = web.web("name" to "Old", "company" to "X")
        repo.sync(K, web)
        val rec = list().single()
        repo.delete(rec.id)
        assertTrue(list().isEmpty())
        repo.sync(K, web)
        assertTrue(web.docs.containsKey(w))
        repo.restore(rec.id)
        assertEquals(1, list().size)
        repo.delete(rec.id)
        clock += RecordsRepository.UNDO_WINDOW_MS + 1
        repo.sync(K, web)
        assertFalse(web.docs.containsKey(w))
        assertTrue(list().isEmpty())
    }

    @Test fun contactsAndBookmarksAreKeptApart() = runTest(dispatcher) {
        web.web("name" to "Priya", "company" to "Acme")
        val bookmarks = FakeRecordRemote().apply { web("title" to "Docs", "url" to "https://x.test", "category" to "Work") }
        repo.sync(K, web); repo.sync(RecordKind.Bookmark, bookmarks)
        assertEquals(1, list().size)
        assertEquals("Docs", repo.observe(RecordKind.Bookmark).first().single().fields.s("title"))
        // An empty website list for one kind leaves the other alone
        repo.sync(RecordKind.Bookmark, FakeRecordRemote())
        assertEquals(1, list().size)
    }
}
