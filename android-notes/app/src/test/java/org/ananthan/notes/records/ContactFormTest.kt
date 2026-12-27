package org.ananthan.notes.records

import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.ananthan.notes.ui.records.changesIn
import org.ananthan.notes.ui.records.formOf
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ContactFormTest {
    private fun fields(vararg f: Pair<String, String>) = JsonObject(f.associate { (k, v) -> k to JsonPrimitive(v) })
    private val amara = fields("name" to "Amara Okafor", "company" to "Northwind", "phone" to "+1 416 555 0101", "photo" to "data:image/jpeg;base64,xx")

    @Test fun `someone new starts empty and external`() {
        val form = formOf(null)
        assertEquals("External", form["type"])
        assertTrue(form.filterKeys { it != "type" }.values.all { it.isEmpty() })
    }

    @Test fun `the form shows what a contact has`() {
        val form = formOf(amara)
        assertEquals("Amara Okafor", form["name"])
        assertEquals("", form["email"])
        assertEquals("External", form["type"])
    }

    @Test fun `opening and closing changes nothing`() = assertEquals(JsonObject(emptyMap()), changesIn(amara, formOf(amara)))

    @Test fun `only what was changed is sent`() =
        assertEquals(fields("phone" to "+1 416 555 0199"), changesIn(amara, formOf(amara) + ("phone" to " +1 416 555 0199 ")))

    @Test fun `an emptied field is sent as nothing, so the website removes it`() =
        assertEquals(JsonObject(mapOf("phone" to JsonNull)), changesIn(amara, formOf(amara) + ("phone" to "  ")))

    @Test fun `someone new is sent with everything filled in, and the type`() =
        assertEquals(fields("name" to "Ben Carter", "company" to "Contoso", "type" to "External"),
            changesIn(null, formOf(null) + mapOf("name" to "Ben Carter ", "company" to "Contoso")))

    @Test fun `spaces the website stored around a word are not a change`() =
        assertEquals(JsonObject(emptyMap()), changesIn(fields("name" to "Chen Wei ", "company" to "Fabrikam"), formOf(fields("name" to "Chen Wei ", "company" to "Fabrikam"))))
}

class BookmarkFormTest {
    private val guide = JsonObject(mapOf("title" to JsonPrimitive("Kotlin guide"), "url" to JsonPrimitive("https://example.com/guide"),
        "tags" to kotlinx.serialization.json.JsonArray(listOf(JsonPrimitive("kotlin"), JsonPrimitive("docs")))))
    private fun changes(vararg to: Pair<String, String>, of: JsonObject = guide) = org.ananthan.notes.ui.records.bookmarkChanges(of, org.ananthan.notes.ui.records.bookmarkForm(of) + to)

    @Test fun `opening and closing changes nothing`() = assertEquals(JsonObject(emptyMap()), changes())
    @Test fun `only what was changed is sent`() = assertEquals(JsonObject(mapOf("notes" to JsonPrimitive("for Monday"))), changes("notes" to "for Monday"))
    @Test fun `a title can't be emptied by accident`() = assertEquals(JsonObject(emptyMap()), changes("title" to "  "))
    @Test fun `tags come apart at the commas`() =
        assertEquals(JsonObject(mapOf("tags" to kotlinx.serialization.json.JsonArray(listOf(JsonPrimitive("kotlin"), JsonPrimitive("a b"))))), changes("tags" to "kotlin, , a b,"))
    @Test fun `no collection means unsorted`() = assertEquals(JsonObject(emptyMap()), changes("category" to ""))
    @Test fun `a picture keeps its link`() {
        val picture = JsonObject(guide + ("kind" to JsonPrimitive("image")))
        assertEquals(JsonObject(emptyMap()), changes("url" to "https://elsewhere.example", of = picture))
    }
}
