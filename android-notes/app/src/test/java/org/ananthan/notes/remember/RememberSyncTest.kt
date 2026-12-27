package org.ananthan.notes.remember

import android.graphics.Bitmap
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.runTest
import org.ananthan.notes.api.RememberDto
import org.ananthan.notes.api.RememberFileDto
import org.ananthan.notes.api.RememberRemote
import org.ananthan.notes.data.NotesDb
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.GraphicsMode
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.nio.file.Files

/** The website's Remember list, in memory. Parking is idempotent by clientId, like the real one. */
class FakeRememberRemote : RememberRemote {
    val items = linkedMapOf<String, RememberDto>()
    val bytes = mutableMapOf<String, ByteArray>()
    var offline = false
    var loseNextReply = false
    var parkCalls = 0
    /** When set, parking waits for it: an upload still on its way. */
    var holdPark: kotlinx.coroutines.CompletableDeferred<Unit>? = null
    var downloads = 0
    private var next = 0
    private fun id() = "srv${++next}"

    fun webItem(text: String, picture: ByteArray? = null): RememberDto {
        val files = picture?.let { val f = RememberFileDto(id(), "photo.jpg", "image/jpeg", it.size.toLong()); bytes[f.id] = it; listOf(f) } ?: emptyList()
        return RememberDto(id(), null, text, files, "2026-12-23T09:00:00Z", "2026-12-23T09:00:00Z").also { items[it.id] = it }
    }

    private fun net() { if (offline) throw IOException("offline") }

    override suspend fun rememberList(): List<RememberDto> { net(); return items.values.reversed() }
    override suspend fun park(clientId: String, text: String, picture: File?): RememberDto {
        net(); parkCalls++
        holdPark?.await()
        val dto = items.values.firstOrNull { it.clientId == clientId } ?: run {
            val files = picture?.let { val f = RememberFileDto(id(), it.name, "image/jpeg", it.length()); bytes[f.id] = it.readBytes(); listOf(f) } ?: emptyList()
            RememberDto(id(), clientId, text, files, "2026-12-23T10:00:00Z", "2026-12-23T10:00:00Z").also { items[it.id] = it }
        }
        if (loseNextReply) { loseNextReply = false; throw IOException("connection dropped") }
        return dto
    }
    override suspend fun editRemember(id: String, text: String): RememberDto {
        net(); val d = items[id]!!.copy(text = text); items[id] = d; return d
    }
    override suspend fun deleteRemember(id: String) { net(); items.remove(id)?.files?.forEach { bytes.remove(it.id) } }
    override suspend fun rememberFile(id: String, fileId: String): ByteArray { net(); downloads++; return bytes[fileId]!! }
}

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class RememberSyncTest {
    private val dispatcher = StandardTestDispatcher()
    private val db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), NotesDb::class.java)
        .allowMainThreadQueries().setQueryCoroutineContext(dispatcher).build()
    private val dir: File = Files.createTempDirectory("remember").toFile()
    private var clock = 1_000_000L
    private val web = FakeRememberRemote()
    private val repo = RememberRepository(db, dir, web, now = { clock }, io = dispatcher)
    @After fun close() = db.close()

    private fun photo(): ByteArray {
        val out = ByteArrayOutputStream()
        Bitmap.createBitmap(400, 300, Bitmap.Config.ARGB_8888).compress(Bitmap.CompressFormat.JPEG, 90, out)
        return out.toByteArray()
    }

    @Test fun parkedOnThePhoneIsUploadedOnceWithItsPhoto() = runTest(dispatcher) {
        val item = repo.addPicture(photo(), "Receipt")!!
        assertFalse(repo.sync().offline)
        val up = web.items.values.single()
        assertEquals(item.id, up.clientId)
        assertEquals("Receipt", up.text)
        assertArrayEquals(File(item.imagePath!!).readBytes(), web.bytes[up.files.single().id])
        repo.sync()
        assertEquals(1, web.parkCalls)
        assertEquals(up.id, repo.items().first().single().serverId)
    }

    @Test fun offlineItemsWaitAndGoLater() = runTest(dispatcher) {
        repo.addNote("Call the plumber")
        web.offline = true
        assertTrue(repo.sync().offline)
        assertNull(repo.items().first().single().serverId)
        web.offline = false
        repo.sync()
        assertEquals("Call the plumber", web.items.values.single().text)
    }

    @Test fun aLostReplyDoesNotMakeASecondCopy() = runTest(dispatcher) {
        repo.addNote("Once only")
        web.loseNextReply = true
        repo.sync()
        repo.sync()
        assertEquals(1, web.items.size)
        assertEquals(1, repo.items().first().size)
        assertEquals(web.items.keys.single(), repo.items().first().single().serverId)
    }

    @Test fun knowsWhatTheWebsiteDoesNotHaveYet() = runTest(dispatcher) {
        suspend fun waiting() = repo.pendingCount().first()
        web.webItem("From the laptop")
        repo.sync()
        assertEquals("what came from the website isn't waiting", 0, waiting())
        val mine = repo.addNote("Call the plumber")!!
        assertEquals("new", 1, waiting())
        repo.sync()
        assertEquals("sent", 0, waiting())
        repo.setText(mine.id, "Call the plumber on Monday")
        assertEquals("reworded", 1, waiting())
        repo.sync()
        repo.delete(mine.id)
        assertEquals("deleted here, still there", 1, waiting())
        clock += RememberRepository.UNDO_WINDOW_MS + 1
        repo.sync()
        assertEquals("deleted there too", 0, waiting())
        repo.delete(repo.addNote("Never mind")!!.id)
        assertEquals("made and deleted here: nothing to send", 0, waiting())
    }

    @Test fun itemsParkedOnTheWebsiteAppear() = runTest(dispatcher) {
        web.webItem("From the laptop")
        repo.sync()
        val got = repo.items().first().single()
        assertEquals("From the laptop", got.text)
        assertEquals(java.time.Instant.parse("2026-12-23T09:00:00Z").toEpochMilli(), got.createdAt)
    }

    @Test fun deletedOnTheWebsiteDisappears() = runTest(dispatcher) {
        val w = web.webItem("Gone soon")
        repo.sync()
        web.items.remove(w.id)
        repo.sync()
        assertEquals(0, repo.count().first())
    }

    @Test fun editsGoBothWays() = runTest(dispatcher) {
        val w = web.webItem("Buy flours")
        repo.sync()
        val local = repo.items().first().single()
        repo.setText(local.id, "Buy flour and yeast")
        repo.sync()
        assertEquals("Buy flour and yeast", web.items[w.id]!!.text)
        web.items[w.id] = web.items[w.id]!!.copy(text = "Buy flour, yeast and salt")
        repo.sync()
        assertEquals("Buy flour, yeast and salt", repo.items().first().single().text)
    }

    @Test fun aPhoneEditIsNotOverwrittenWhileOffline() = runTest(dispatcher) {
        web.webItem("Draft")
        repo.sync()
        web.offline = true
        repo.setText(repo.items().first().single().id, "Phone words")
        repo.sync()
        assertEquals("Phone words", repo.items().first().single().text)
    }

    @Test fun deleteWaitsForTheUndoWindowThenReachesTheWebsite() = runTest(dispatcher) {
        val w = web.webItem("Old idea")
        repo.sync()
        val local = repo.items().first().single()
        repo.delete(local.id)
        assertEquals(0, repo.count().first())
        repo.sync()
        assertTrue("undo still possible", web.items.containsKey(w.id))
        repo.restore(local)
        assertEquals(1, repo.count().first())
        repo.delete(local.id)
        clock += RememberRepository.UNDO_WINDOW_MS + 1
        repo.sync()
        assertFalse(web.items.containsKey(w.id))
        assertEquals(0, repo.count().first())
    }

    @Test fun madeIntoATaskLeavesTheWebsiteToo() = runTest(dispatcher) {
        val item = repo.addPicture(photo())!!
        repo.sync()
        repo.done(item.id)
        repo.sync()
        assertTrue(web.items.isEmpty())
        assertFalse(File(item.imagePath!!).exists())
    }

    @Test fun aWebsitePictureIsFetchedOnceForThePhone() = runTest(dispatcher) {
        val pic = photo()
        web.webItem("Whiteboard", pic)
        repo.sync()
        val item = repo.items().first().single()
        val path = repo.picture(item)!!
        assertArrayEquals(pic, File(path).readBytes())
        repo.picture(repo.items().first().single())
        assertEquals(1, web.downloads)
        repo.sync() // syncing again keeps the downloaded copy
        assertEquals(path, repo.items().first().single().imagePath)
    }

    @Test fun websiteFilesAreListedOnThePhone() = runTest(dispatcher) {
        val w = web.webItem("Contract")
        web.items[w.id] = w.copy(files = listOf(RememberFileDto("f9", "contract.pdf", "application/pdf", 2048)))
        repo.sync()
        assertEquals(listOf("contract.pdf"), repo.items().first().single().remoteFiles().map { it.name })
    }

    @Test fun madeIntoATaskWhileItsUploadIsUnderwayDoesNotComeBack() = runTest(dispatcher) {
        val item = repo.addNote("Swiped mid-upload")
        web.holdPark = kotlinx.coroutines.CompletableDeferred()
        val first = async { repo.sync() }
        testScheduler.advanceUntilIdle() // the upload has started and is waiting
        val swipe = async { repo.done(item!!.id) }
        testScheduler.advanceUntilIdle()
        web.holdPark!!.complete(Unit)
        first.await(); swipe.await()
        repo.sync()
        assertEquals(0, repo.count().first())
        assertTrue("the website copy is removed too", web.items.isEmpty())
    }
}
