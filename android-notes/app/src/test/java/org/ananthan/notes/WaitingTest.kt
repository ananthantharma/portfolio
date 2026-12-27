package org.ananthan.notes

import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import org.ananthan.notes.api.DraftTask
import org.ananthan.notes.records.RecordKind
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Settings says what is still waiting to go to the website, and asks before clearing the phone would lose it. */
@RunWith(RobolectricTestRunner::class)
class WaitingTest {
    private val app = ApplicationProvider.getApplicationContext<NotesApp>().container

    @Test fun countsEverythingTheWebsiteDoesNotHaveYet() = runBlocking {
        assertEquals(0, app.waiting().first())
        app.repo.createPage("Packing list", null, "book", "<p>Boxes</p>")
        assertEquals("a note", 1, app.waiting().first())
        app.tasks.addTask(DraftTask("Call the plumber"), null)
        assertEquals("and a task", 2, app.waiting().first())
        app.remember.addNote("Parking ticket")
        assertEquals("and something parked", 3, app.waiting().first())
        app.records.create(RecordKind.Contact, buildJsonObject { put("name", "Sam Lee") })
        app.records.create(RecordKind.Bookmark, buildJsonObject { put("title", "Trails") })
        assertEquals("and a contact and a bookmark", 5, app.waiting().first())
    }
}
