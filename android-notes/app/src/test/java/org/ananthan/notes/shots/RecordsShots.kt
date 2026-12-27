package org.ananthan.notes.shots

import android.graphics.BitmapFactory
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.asImageBitmap
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.ananthan.notes.ui.common.Tab
import org.ananthan.notes.ui.records.BookmarkActions
import org.ananthan.notes.ui.records.BookmarksScreen
import org.ananthan.notes.ui.records.ContactActions
import org.ananthan.notes.ui.records.ContactsScreen
import org.ananthan.notes.ui.records.RecordsUi
import org.junit.Test

class RecordsShots : ScreenShots() {
    private val people = RecordsUi(Sample.people, Sample.people)
    private val links = RecordsUi(Sample.links, Sample.links)

    @Test fun contactOpen() = both("contact-open") { Tabbed(Tab.Contacts) { ContactsScreen(people, ContactActions(), startWith = "1") } }
    @Test fun contactEdit() = both("contact-edit", { tap("Edit") }) { Tabbed(Tab.Contacts) { ContactsScreen(people, ContactActions(), startWith = "3") } }
    @Test fun contactRole() = both("contact-role", { tap("Edit"); settle(); tap("Role") }) { Tabbed(Tab.Contacts) { ContactsScreen(people, ContactActions(), startWith = "3") } }
    @Test fun contactNew() = both("contact-new", { press("New contact") }) { Tabbed(Tab.Contacts) { ContactsScreen(people, ContactActions()) } }
    @Test fun contactGemini() = both("contact-gemini") { Tabbed(Tab.Contacts) { ContactsScreen(people, ContactActions(), startReading = true) } }
    @Test fun contactsEmpty() = both("contacts-empty") { Tabbed(Tab.Contacts) { ContactsScreen(RecordsUi(emptyList(), emptyList()), ContactActions()) } }
    @Test fun bookmarkOpen() = both("bookmark-open") { Tabbed(Tab.Bookmarks) { BookmarksScreen(links, BookmarkActions(), startWith = "1") } }
    @Test fun bookmarkPicture() = both("bookmark-picture") {
        val whiteboard = links.shown.map { if (it.id != "3") it else it.copy(fields = JsonObject(it.fields + mapOf("kind" to JsonPrimitive("image"), "title" to JsonPrimitive("Screenshot of the offer")))) }
        val shot = remember { Sample.picture().bytes.let { BitmapFactory.decodeByteArray(it, 0, it.size).asImageBitmap() } }
        Tabbed(Tab.Bookmarks) { BookmarksScreen(RecordsUi(whiteboard, whiteboard), BookmarkActions(thumb = { shot }), startWith = "3") }
    }
    @Test fun bookmarkAdd() = both("bookmark-add") { Tabbed(Tab.Bookmarks) { BookmarksScreen(links, BookmarkActions(), startAdding = true) } }
    @Test fun bookmarksEmpty() = both("bookmarks-empty") { Tabbed(Tab.Bookmarks) { BookmarksScreen(RecordsUi(emptyList(), emptyList()), BookmarkActions()) } }
}
