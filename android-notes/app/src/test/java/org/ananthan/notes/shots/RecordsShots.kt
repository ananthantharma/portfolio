package org.ananthan.notes.shots

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Scaffold
import androidx.compose.ui.Modifier
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.ananthan.notes.records.Rec
import org.ananthan.notes.ui.common.BottomBar
import org.ananthan.notes.ui.common.Tab
import org.ananthan.notes.ui.records.BookmarkActions
import org.ananthan.notes.ui.records.BookmarksScreen
import org.ananthan.notes.ui.records.ContactActions
import org.ananthan.notes.ui.records.ContactsScreen
import org.ananthan.notes.ui.records.RecordsUi
import org.junit.Test
import org.robolectric.annotation.Config

class RecordsShots : ScreenShots() {
    private fun rec(id: String, synced: Boolean = true, vararg f: Pair<String, Any>) = Rec(id, if (synced) "s$id" else null,
        JsonObject(f.associate { (k, v) -> k to when (v) { is Boolean -> JsonPrimitive(v); is List<*> -> JsonArray(v.map { JsonPrimitive(it as String) }); else -> JsonPrimitive(v.toString()) } }), synced)

    private val people = listOf(
        rec("1", true, "name" to "Amara Okafor", "company" to "Northwind", "position" to "Director", "phone" to "+1 416 555 0101", "type" to "External", "email" to "amara@example.com"),
        rec("2", true, "name" to "Ben Carter", "company" to "Contoso", "position" to "Manager", "type" to "Internal"),
        rec("3", true, "name" to "Chen Wei", "company" to "Fabrikam", "position" to "Senior / Lead", "phone" to "+1 647 555 0144", "department" to "Strategic Sourcing / Procurement"),
        rec("4", false, "name" to "Diego Santos", "company" to "Tailspin", "position" to "Consultant / Freelance", "phone" to "+1 905 555 0190"),
        rec("5", true, "name" to "Elena Rossi", "company" to "Litware", "position" to "Vice President (VP)", "type" to "External", "email" to "elena@example.com"),
        rec("6", true, "name" to "Farah Haddad", "company" to "Northwind", "position" to "Individual Contributor / Specialist", "phone" to "+1 416 555 0122"),
        rec("7", true, "name" to "Grace Kim", "company" to "Contoso", "position" to "C-Suite / Executive", "type" to "Internal"),
    )
    private val links = listOf(
        rec("1", true, "title" to "Kotlin coroutines guide", "url" to "https://kotlinlang.org/docs/coroutines-guide.html", "category" to "Dev", "favorite" to true, "tags" to listOf("kotlin")),
        rec("2", true, "title" to "Compose layouts basics", "url" to "https://developer.android.com/develop/ui/compose/layouts/basics", "category" to "Dev"),
        rec("3", true, "title" to "Quarterly vendor review template", "url" to "https://docs.example.com/vendor-review", "category" to "Work", "siteName" to "Docs"),
        rec("4", false, "title" to "Best hiking trails near Toronto", "url" to "https://www.example.org/trails", "category" to "Unsorted"),
        rec("5", true, "title" to "TFSA contribution room explained", "url" to "https://www.canada.ca/tfsa", "category" to "Money", "favorite" to true),
        rec("6", true, "title" to "Supplier risk scoring model", "url" to "https://intranet.example.com/risk", "category" to "Work"),
    )

    @Test fun contacts() = shot("contacts") { Bar(Tab.Contacts) { ContactsScreen(RecordsUi(people, people), ContactActions()) } }
    @Test fun contactOpen() = shot("contact-open") { Bar(Tab.Contacts) { ContactsScreen(RecordsUi(people, people), ContactActions(), startWith = "1") } }
    @Test fun bookmarks() = shot("bookmarks") { Bar(Tab.Bookmarks) { BookmarksScreen(RecordsUi(links, links), BookmarkActions()) } }
    @Test fun bookmarkAdd() = shot("bookmark-add") { Bar(Tab.Bookmarks) { BookmarksScreen(RecordsUi(links, links), BookmarkActions(), startAdding = true) } }
    @Test fun contactGemini() = shot("contact-gemini") { Bar(Tab.Contacts) { ContactsScreen(RecordsUi(people, people), ContactActions(), startReading = true) } }
    @Test fun contactsDark() = shot("contacts-dark", dark = true) { Bar(Tab.Contacts) { ContactsScreen(RecordsUi(people, people), ContactActions()) } }
    @Config(qualifiers = "w360dp-h760dp-xxhdpi")
    @Test fun narrowBar() = shot("bar-360") { Bar(Tab.Bookmarks) { BookmarksScreen(RecordsUi(links, links), BookmarkActions()) } }

    @androidx.compose.runtime.Composable
    private fun Bar(tab: Tab, content: @androidx.compose.runtime.Composable () -> Unit) {
        Scaffold(bottomBar = { BottomBar(tab, mapOf(Tab.Remember to 3)) {} }) { p -> Box(Modifier.fillMaxSize().then(Modifier.padding(p))) { content() } }
    }
}
