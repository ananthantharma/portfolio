package org.ananthan.notes.remember

import android.graphics.Bitmap
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.runTest
import org.ananthan.notes.data.NotesDb
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.io.ByteArrayOutputStream
import java.io.File
import java.nio.file.Files

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@org.robolectric.annotation.GraphicsMode(org.robolectric.annotation.GraphicsMode.Mode.NATIVE)
class RememberRepositoryTest {
    private val dispatcher = StandardTestDispatcher()
    private val db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), NotesDb::class.java)
        .allowMainThreadQueries().setQueryCoroutineContext(dispatcher).build()
    private val dir: File = Files.createTempDirectory("remember").toFile()
    private var clock = 1_000L
    private val repo = RememberRepository(db, dir, now = { clock }, io = dispatcher)
    @After fun close() = db.close()

    private fun photo(w: Int = 3000, h: Int = 2000): ByteArray {
        val out = ByteArrayOutputStream()
        Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888).compress(Bitmap.CompressFormat.JPEG, 90, out)
        return out.toByteArray()
    }

    @Test fun notesAreParkedNewestFirst() = runTest(dispatcher) {
        repo.addNote("  Call the plumber  "); clock = 2_000
        repo.addNote("Idea: share notes with Priya")
        assertEquals(listOf("Idea: share notes with Priya", "Call the plumber"), repo.items().first().map { it.text })
        assertEquals(2, repo.count().first())
    }

    @Test fun blankNoteIsIgnored() = runTest(dispatcher) {
        assertNull(repo.addNote("   "))
        assertEquals(0, repo.count().first())
    }

    @Test fun pictureIsShrunkAndKeptOnThePhone() = runTest(dispatcher) {
        val item = repo.addPicture(photo(), "Receipt")!!
        val file = File(item.imagePath!!)
        assertTrue(file.exists())
        assertEquals("Receipt", item.text)
        val o = android.graphics.BitmapFactory.Options().apply { inJustDecodeBounds = true }
        android.graphics.BitmapFactory.decodeFile(file.path, o)
        assertEquals(1600, maxOf(o.outWidth, o.outHeight))
    }

    @Test fun notAPictureIsRefused() = runTest(dispatcher) {
        assertNull(repo.addPicture("hello".toByteArray()))
        assertEquals(0, repo.count().first())
    }

    @Test fun deleteThenUndoKeepsThePicture() = runTest(dispatcher) {
        val item = repo.addPicture(photo())!!
        val gone = repo.delete(item.id)!!
        assertEquals(0, repo.count().first())
        repo.restore(gone)
        assertEquals(listOf(item.id), repo.items().first().map { it.id })
        assertTrue(File(item.imagePath!!).exists())
    }

    @Test fun tidyRemovesPicturesOfDeletedItemsOnceUndoHasPassed() = runTest(dispatcher) {
        val kept = repo.addPicture(photo())!!
        val gone = repo.addPicture(photo())!!
        repo.delete(gone.id)
        repo.tidy(); assertTrue(File(gone.imagePath!!).exists()) // undo still possible
        clock += 10 * 60_000
        repo.tidy()
        assertFalse(File(gone.imagePath!!).exists())
        assertTrue(File(kept.imagePath!!).exists())
    }

    @Test fun editingTheText() = runTest(dispatcher) {
        val item = repo.addNote("Buy flours")!!
        repo.setText(item.id, "Buy flour and yeast")
        assertEquals("Buy flour and yeast", repo.items().first().single().text)
    }

    @Test fun sortedIntoATaskLeavesNoPictureBehind() = runTest(dispatcher) {
        val item = repo.addPicture(photo())!!
        repo.done(item.id)
        assertEquals(0, repo.count().first())
        assertFalse(File(item.imagePath!!).exists())
    }
}
