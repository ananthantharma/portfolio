package org.ananthan.notes.data

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.ananthan.notes.files.PendingUpload
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.io.File

/** The phone already has a version-1 database: the upgrade must keep everything in it. */
@RunWith(RobolectricTestRunner::class)
class MigrationTest {
    private val ctx = ApplicationProvider.getApplicationContext<Context>()

    private fun createVersion1(file: File) = createVersion(file, 1)

    private fun createVersion(file: File, version: Int) {
        val schema = Json.parseToJsonElement(File("schemas/org.ananthan.notes.data.NotesDb/$version.json").readText()).jsonObject["database"]!!.jsonObject
        val db = SQLiteDatabase.openOrCreateDatabase(file, null)
        schema["entities"]!!.jsonArray.forEach { e ->
            val o = e.jsonObject
            val table = o["tableName"]!!.jsonPrimitive.content
            db.execSQL(o["createSql"]!!.jsonPrimitive.content.replace("\${TABLE_NAME}", table))
            o["indices"]?.jsonArray?.forEach { i -> db.execSQL(i.jsonObject["createSql"]!!.jsonPrimitive.content.replace("\${TABLE_NAME}", table)) }
        }
        schema["setupQueries"]!!.jsonArray.forEach { db.execSQL(it.jsonPrimitive.content) }
        db.execSQL("INSERT INTO tasks (id, title, priority, notes, done, subtasks, isLocalOnly) VALUES ('T1', 'Keep me', 'High', '', 0, '[]', 0)")
        db.execSQL("INSERT INTO pages (id, title, isStarred, isFlagged, isImportant, `order`, hasLocalCopy, isLocalOnly, searchText, preview) VALUES ('P1', 'Page', 1, 0, 0, 0, 1, 0, '', '')")
        db.version = version
        db.close()
    }

    @Test fun upgradeKeepsTasksAndPagesAndAddsFiles() = runBlocking {
        val file = ctx.getDatabasePath("migrate-test.db").also { it.parentFile!!.mkdirs(); it.delete() }
        createVersion1(file)
        val db = Room.databaseBuilder(ctx, NotesDb::class.java, file.absolutePath).addMigrations(*NotesDb.MIGRATIONS).allowMainThreadQueries().build()
        val t = db.tasks().get("T1")!!
        assertEquals("Keep me", t.title)
        assertTrue(t.files.isEmpty())
        assertEquals("Page", db.pages().get("P1")!!.title)
        db.files().add(PendingUpload("U1", "task", "T1", "/x", "a.pdf", "application/pdf", 3, 1L))
        assertEquals(1, db.files().all().size)
        db.close()
    }

    @Test fun upgradeFromVersion2AddsTheRememberList() = runBlocking {
        val file = ctx.getDatabasePath("migrate-test-2.db").also { it.parentFile!!.mkdirs(); it.delete() }
        createVersion(file, 2)
        val db = Room.databaseBuilder(ctx, NotesDb::class.java, file.absolutePath).addMigrations(*NotesDb.MIGRATIONS).allowMainThreadQueries().build()
        assertEquals("Keep me", db.tasks().get("T1")!!.title)
        db.parked().put(org.ananthan.notes.remember.ParkedItem("R1", "Call the plumber", null, 5))
        assertEquals("Call the plumber", db.parked().get("R1")!!.text)
        db.close()
    }

    @Test fun upgradeFromVersion3AddsContactsAndBookmarks() = runBlocking {
        val file = ctx.getDatabasePath("migrate-test-3.db").also { it.parentFile!!.mkdirs(); it.delete() }
        createVersion(file, 3)
        val db = Room.databaseBuilder(ctx, NotesDb::class.java, file.absolutePath).addMigrations(*NotesDb.MIGRATIONS).allowMainThreadQueries().build()
        assertEquals("Keep me", db.tasks().get("T1")!!.title)
        db.records().put(org.ananthan.notes.records.RecordEntity("C1", "contact", null, "{}", updatedAt = 1))
        assertEquals("contact", db.records().get("C1")!!.kind)
        db.close()
    }
}
