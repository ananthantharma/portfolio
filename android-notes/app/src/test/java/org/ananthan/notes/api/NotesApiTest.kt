package org.ananthan.notes.api

import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.OkHttpClient
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test

class NotesApiTest {
    private val server = MockWebServer()
    private lateinit var api: NotesApi

    private fun body(name: String) = javaClass.classLoader!!.getResource("api/$name.json")!!.readText()
    private fun ok(name: String) = server.enqueue(MockResponse.Builder().code(200).body(body(name)).build())

    @Before
    fun setUp() {
        server.start()
        api = NotesApi(server.url("/"), OkHttpClient()) { "__Secure-next-auth.session-token=abc" }
    }

    @After
    fun tearDown() = server.close()

    @Test
    fun notebooksSendsCookieAndParses() = runTest {
        ok("categories")
        val list = api.notebooks()
        val req = server.takeRequest()
        assertEquals("/api/notes/categories", req.url.encodedPath)
        assertEquals("__Secure-next-auth.session-token=abc", req.headers["Cookie"])
        assertEquals(listOf("Work", "Vendors"), list.map { it.name })
        assertEquals("#4f46e5", list[0].color)
        assertEquals("vendor", list[1].kind)
    }

    @Test
    fun sectionsAskForTheNotebook() = runTest {
        ok("sections")
        val list = api.sections("6650a1b2c3d4e5f6a7b8c9d1")
        assertEquals("6650a1b2c3d4e5f6a7b8c9d1", server.takeRequest().url.queryParameter("categoryId"))
        assertEquals("6650a1b2c3d4e5f6a7b8c9d1", list.single().categoryId)
    }

    @Test
    fun pageListsUseTitlesSummary() = runTest {
        ok("pages"); ok("pages")
        val inSection = api.pagesInSection("S1")
        var req = server.takeRequest()
        assertEquals("S1", req.url.queryParameter("sectionId"))
        assertEquals("titles", req.url.queryParameter("summary"))
        api.pagesInNotebook("N1")
        req = server.takeRequest()
        assertEquals("N1", req.url.queryParameter("categoryId"))
        assertEquals("titles", req.url.queryParameter("summary"))
        assertEquals(2, inSection[0].tabs.size)
        assertTrue(inSection[0].isStarred)
    }

    @Test
    fun refIdsAcceptStringNullOrPopulatedObject() = runTest {
        ok("pages")
        val list = api.pagesInSection("S1")
        assertEquals("7750a1b2c3d4e5f6a7b8c901", list[0].sectionId)
        assertNull(list[0].categoryId)
        assertNull(list[1].sectionId)
        assertEquals("6650a1b2c3d4e5f6a7b8c9d1", list[1].categoryId)
    }

    @Test
    fun pageReturnsTabsWithContent() = runTest {
        ok("page")
        val page = api.page("8850a1b2c3d4e5f6a7b8c001")!!
        assertEquals("/api/notes/pages/8850a1b2c3d4e5f6a7b8c001", server.takeRequest().url.encodedPath)
        assertTrue(page.tabs[0].content.contains("Agenda"))
        assertEquals("2026-12-19T09:00:00.000Z", page.updatedAt)
        assertEquals("7750a1b2c3d4e5f6a7b8c901", page.sectionId)
    }

    @Test
    fun missingPageIsNull() = runTest {
        server.enqueue(MockResponse.Builder().code(404).body("""{"success":false,"error":"Page not found"}""").build())
        assertNull(api.page("x"))
    }

    @Test
    fun signedOutThrowsAuthExpired() = runTest {
        server.enqueue(MockResponse.Builder().code(401).body("""{"error":"Unauthorized"}""").build())
        try { api.notebooks(); fail("expected AuthExpiredException") } catch (_: AuthExpiredException) {}
    }

    @Test
    fun badRequestThrowsApiExceptionWithMessage() = runTest {
        server.enqueue(MockResponse.Builder().code(400).body("""{"success":false,"error":"Title cannot be more than 100 characters"}""").build())
        try { api.createPage("t", sectionId = "S", notebookId = null, tabs = emptyList()); fail() } catch (e: ApiException) {
            assertEquals(400, e.code)
            assertTrue(e.message!!.contains("100 characters"))
        }
    }

    @Test
    fun searchKeepsOnlyPages() = runTest {
        ok("search")
        val results = api.search("bud get")
        assertEquals("bud get", server.takeRequest().url.queryParameter("search"))
        assertEquals(listOf("Budget review", "Budget 2027"), results.map { it.title })
    }

    @Test
    fun flaggedAsksForFlaggedTitlesFromEveryNotebook() = runTest {
        ok("pages")
        val results = api.flagged()
        val url = server.takeRequest().url
        assertEquals("true", url.queryParameter("isFlagged"))
        assertEquals("titles", url.queryParameter("summary"))
        assertEquals(null, url.queryParameter("sectionId"))
        assertEquals(listOf("Weekly sync", "Ideas"), results.map { it.title })
    }

    @Test
    fun updateTabsSendsTabsWithoutIdForNewTabs() = runTest {
        ok("page")
        api.updateTabs("P1", listOf(TabDto(_id = "T1", title = "Notes", content = "<p>a</p>"), TabDto(_id = null, title = "New", content = "<p>b</p>", order = 1)))
        val req = server.takeRequest()
        assertEquals("PUT", req.method)
        assertEquals("/api/notes/pages/P1", req.url.encodedPath)
        val sent = Json.parseToJsonElement(req.body!!.utf8()).jsonObject
        assertEquals(setOf("tabs"), sent.keys)
        val tabs = sent["tabs"]!!.jsonArray
        assertEquals("T1", tabs[0].jsonObject["_id"]!!.jsonPrimitive.content)
        assertFalse(tabs[1].jsonObject.containsKey("_id"))
        assertEquals("<p>b</p>", tabs[1].jsonObject["content"]!!.jsonPrimitive.content)
    }

    @Test
    fun createPageSendsParentAndTabs() = runTest {
        server.enqueue(MockResponse.Builder().code(201).body(body("page")).build())
        val page = api.createPage("Weekly sync", sectionId = null, notebookId = "N1", tabs = listOf(TabDto(title = "Weekly sync", content = "<p>x</p>")))
        val req = server.takeRequest()
        assertEquals("POST", req.method)
        val sent = Json.parseToJsonElement(req.body!!.utf8()).jsonObject
        assertEquals("N1", sent["categoryId"]!!.jsonPrimitive.content)
        assertFalse(sent.containsKey("sectionId"))
        assertEquals("Weekly sync", sent["title"]!!.jsonPrimitive.content)
        assertEquals("8850a1b2c3d4e5f6a7b8c001", page._id)
    }

    @Test
    fun accountReadsSessionEmail() = runTest {
        ok("session")
        assertEquals("me@example.test", api.account())
        assertEquals("/api/auth/session", server.takeRequest().url.encodedPath)
    }

    @Test
    fun updateFieldsSendsOnlyThoseFields() = runTest {
        ok("page")
        api.updateFields("P1", mapOf("isStarred" to true))
        val req = server.takeRequest()
        assertEquals("PUT", req.method)
        assertEquals("""{"isStarred":true}""", req.body!!.utf8())
    }
}
