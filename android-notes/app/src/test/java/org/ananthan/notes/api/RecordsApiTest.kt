package org.ananthan.notes.api

import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import org.ananthan.notes.records.str
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Test

class RecordsApiTest {
    private val server = MockWebServer()
    private lateinit var api: NotesApi
    private fun reply(code: Int, body: String) = server.enqueue(MockResponse.Builder().code(code).body(body).build())
    private fun sent() = server.takeRequest().let { it to Json.parseToJsonElement(it.body!!.utf8()).jsonObject }

    @Before fun setUp() { server.start(); api = NotesApi(server.url("/"), OkHttpClient()) { "c=1" } }
    @After fun tearDown() = server.close()

    @Test fun contactsListAndCreateUseTheEnvelopeAndSendThePhonesId() = runTest {
        reply(200, """{"success":true,"data":[{"_id":"a1","name":"Priya","company":"Acme"}]}""")
        assertEquals("Priya", api.contacts.list().single().str("name"))
        reply(201, """{"success":true,"data":{"_id":"a2","name":"Sam","company":"Globex","clientId":"p-1"}}""")
        assertEquals("a2", api.contacts.create("p-1", buildJsonObject { put("name", "Sam"); put("company", "Globex") }))
        server.takeRequest()
        val (req, body) = sent()
        assertEquals("POST", req.method); assertEquals("/api/contacts", req.url.encodedPath)
        assertEquals("p-1", body.str("clientId")); assertEquals("Sam", body.str("name"))
    }

    @Test fun contactEditSendsOnlyTheChangesWithNullToClear() = runTest {
        reply(200, """{"success":true,"data":{"_id":"a1"}}""")
        api.contacts.update("a1", JsonObject(mapOf("phone" to JsonPrimitive("222"), "position" to JsonNull)))
        val (req, body) = sent()
        assertEquals("PUT", req.method); assertEquals("/api/contacts/a1", req.url.encodedPath)
        assertEquals(JsonObject(mapOf("phone" to JsonPrimitive("222"), "position" to JsonNull)), body)
    }

    @Test fun readContactSendsTheTextAndScreenshotToTheWebsitesGemini() = runTest {
        reply(200, """{"text":"```json\n{\"name\":\"Priya Shah\",\"company\":\"Acme\",\"position\":\"director\"}\n```"}""")
        val f = api.readContact("Priya Shah, Director at Acme", byteArrayOf(1, 2, 3), "image/jpeg")
        assertEquals("Priya Shah", f.str("name")); assertEquals("Director", f.str("position"))
        val (req, body) = sent()
        assertEquals("POST", req.method); assertEquals("/api/gemini/generate", req.url.encodedPath)
        assertEquals("GEMINI_SCOPED", body.str("apiKey"))
        assertTrue(body.str("prompt")!!.contains("Priya Shah, Director at Acme"))
        val att = (body["attachments"] as kotlinx.serialization.json.JsonArray).single().jsonObject
        assertEquals("image", att.str("type")); assertEquals("image/jpeg", att.str("mimeType"))
        assertEquals("data:image/jpeg;base64,AQID", att.str("content"))
    }

    @Test fun readContactWithNothingFoundSaysSo() = runTest {
        reply(200, """{"text":"I can't see a person here."}""")
        val e = runCatching { api.readContact("hello", null, null) }.exceptionOrNull()
        assertTrue(e is ApiException && e.message!!.contains("Couldn’t find contact details"))
        val (_, body) = sent()
        assertTrue(body["attachments"] == null)
    }

    @Test fun readContactWithoutGeminiAccessSaysSo() = runTest {
        reply(403, """{"error":"Access Denied: You do not have permission to use the managed Gemini API key."}""")
        val e = runCatching { api.readContact("hello", null, null) }.exceptionOrNull()
        assertTrue(e is ApiException && (e as ApiException).code == 403)
    }

    @Test fun bookmarksUseThePlainShape() = runTest {
        reply(200, """{"bookmarks":[{"_id":"b1","title":"Docs","url":"https://x.test","category":"Work"}]}""")
        assertEquals("Docs", api.bookmarks.list().single().str("title"))
        reply(201, """{"success":true,"id":"b2","icon":"","hasThumb":false}""")
        assertEquals("b2", api.bookmarks.create("p-2", buildJsonObject { put("title", "New"); put("url", "https://y.test"); put("category", "Unsorted") }))
        server.takeRequest()
        val (req, body) = sent()
        assertEquals("/api/bookmarks", req.url.encodedPath); assertEquals("p-2", body.str("clientId"))
    }

    @Test fun deletingSomethingAlreadyGoneIsFine() = runTest {
        reply(404, """{"success":false,"error":"Contact not found"}""")
        api.contacts.delete("a1")
        reply(404, """{"error":"Bookmark not found or you do not have permission"}""")
        api.bookmarks.delete("b1")
        assertEquals("DELETE", server.takeRequest().method)
    }

    /** Against the real website running locally: -Dremember.live=<base url>|<session cookie> */
    @Test fun liveRoundTrip() = runBlocking {
        val live = System.getProperty("remember.live").orEmpty()
        assumeTrue(live.isNotEmpty())
        val (base, cookie) = live.split("|", limit = 2)
        val real = NotesApi(base.toHttpUrl(), OkHttpClient()) { cookie }
        val cid = "live-" + System.nanoTime()
        val c = real.contacts.create(cid, buildJsonObject { put("name", "Phone Person"); put("company", "Acme"); put("position", "Director") })
        assertEquals(c, real.contacts.create(cid, buildJsonObject { put("name", "Phone Person"); put("company", "Acme") }))
        real.contacts.update(c, JsonObject(mapOf("phone" to JsonPrimitive("555"), "position" to JsonNull)))
        val got = real.contacts.list().single { it.str("_id") == c }
        assertEquals("555", got.str("phone")); assertEquals(null, got.str("position")); assertEquals(cid, got.str("clientId"))
        real.contacts.delete(c); real.contacts.delete(c)
        assertTrue(real.contacts.list().none { it.str("_id") == c })

        val b = real.bookmarks.create(cid, buildJsonObject { put("title", "Phone link"); put("url", "https://example.com/a"); put("category", "Unsorted") })
        assertEquals(b, real.bookmarks.create(cid, buildJsonObject { put("title", "Phone link"); put("url", "https://example.com/a"); put("category", "Unsorted") }))
        real.bookmarks.update(b, JsonObject(mapOf("favorite" to JsonPrimitive(true), "category" to JsonPrimitive("Work"))))
        val bm = real.bookmarks.list().single { it.str("_id") == b }
        assertEquals("Work", bm.str("category")); assertEquals("true", bm["favorite"].toString())
        real.bookmarkOpened(b)
        real.bookmarks.delete(b); real.bookmarks.delete(b)
        assertTrue(real.bookmarks.list().none { it.str("_id") == b })
    }
}
