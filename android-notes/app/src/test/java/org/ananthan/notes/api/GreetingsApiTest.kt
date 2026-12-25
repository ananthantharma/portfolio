package org.ananthan.notes.api

import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.OkHttpClient
import org.ananthan.notes.greetings.GreetingChange
import org.ananthan.notes.greetings.GreetingHoliday
import org.ananthan.notes.greetings.GreetingPerson
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test

class GreetingsApiTest {
    private val server = MockWebServer()
    private lateinit var api: NotesApi
    private val page = """{"people":[{"_id":"p1","name":"Meera Example","nickname":"","contact":"Meera E","month":12,"day":27,"isChild":false,"note":"","removed":false,"holidays":["h1"]}],
        "holidays":[{"_id":"h1","name":"New Year","date":"2026-01-01","repeats":true,"sample":"Hi"}],
        "sent":[{"_id":"a|b","date":"2026-12-24","contact":"Meera E","occasion":"Birthday","text":"Hi","status":"sent","detail":""}],"contacts":["Meera E"],"paused":true,"today":"2026-12-25"}"""

    private fun reply(code: Int, body: String) = server.enqueue(MockResponse.Builder().code(code).body(body).build())
    @Before fun setUp() { server.start(); api = NotesApi(server.url("/"), OkHttpClient()) { "c=1" } }
    @After fun tearDown() = server.close()

    @Test fun readsThePage() = runTest {
        reply(200, page)
        val s = api.greetings()
        val req = server.takeRequest()
        assertEquals("/api/greetings", req.url.encodedPath); assertEquals("c=1", req.headers["Cookie"])
        assertEquals("p1", s.people.single().id); assertEquals(true, s.paused); assertEquals("sent", s.sent.single().status)
    }

    /** Field names as the website's change() reads them. */
    @Test fun changesUseTheWebsitesNames() = runTest {
        suspend fun sent(change: kotlinx.serialization.json.JsonObject): Any {
            reply(200, page); api.changeGreetings(change)
            val req = server.takeRequest()
            assertEquals("POST", req.method); assertEquals(true, req.headers["Content-Type"]!!.startsWith("application/json"))
            return Json.parseToJsonElement(req.body!!.utf8())
        }
        fun json(s: String): Any = Json.parseToJsonElement(s)
        assertEquals(json("""{"action":"savePerson","id":"p1","name":"M","nickname":"","contact":"C","month":12,"day":27,"isChild":false,"note":"","holidays":["h1"]}"""),
            sent(GreetingChange.savePerson(GreetingPerson("p1", "M", contact = "C", month = 12, day = 27, holidays = listOf("h1")))))
        assertEquals(json("""{"action":"saveHoliday","name":"Eid","date":"2027-03-10","repeats":false,"sample":"","everyone":true}"""),
            sent(GreetingChange.saveHoliday(GreetingHoliday(name = "Eid", date = "2027-03-10"), true)))
        assertEquals(json("""{"action":"tick","id":"p1","holidayId":"h1","on":true}"""), sent(GreetingChange.tick("p1", "h1", true)))
        assertEquals(json("""{"action":"tickAll","holidayId":"h1","on":false}"""), sent(GreetingChange.tickAll("h1", false)))
        assertEquals(json("""{"action":"setRemoved","id":"p1","on":true}"""), sent(GreetingChange.setRemoved("p1", true)))
        assertEquals(json("""{"action":"deleteHoliday","id":"h1"}"""), sent(GreetingChange.deleteHoliday("h1")))
        assertEquals(json("""{"action":"setPaused","on":true}"""), sent(GreetingChange.setPaused(true)))
    }

    @Test fun aRefusalShowsTheWebsitesReason() = runTest {
        reply(403, """{"error":"You do not have access to this page."}""")
        try { api.greetings(); fail() } catch (e: ApiException) { assertEquals(403, e.code); assertEquals("You do not have access to this page.", e.message) }
    }
}
