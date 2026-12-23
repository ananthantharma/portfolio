package org.ananthan.notes.api

import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.runTest
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Test
import java.io.File
import java.nio.file.Files

class RememberApiTest {
    private val server = MockWebServer()
    private lateinit var api: NotesApi
    private fun reply(code: Int, body: String) = server.enqueue(MockResponse.Builder().code(code).body(body).build())
    private val item = """{"id":"r1","clientId":"c-123456789","text":"Hi","files":[{"id":"f1","name":"Photo.jpg","mime":"image/jpeg","size":3}],"createdAt":"2026-12-23T10:00:00.000Z","updatedAt":"2026-12-23T10:00:00.000Z"}"""

    @Before fun setUp() { server.start(); api = NotesApi(server.url("/"), OkHttpClient()) { "c=1" } }
    @After fun tearDown() = server.close()

    @Test fun parkSendsTheWordsThePhotoAndThePhonesId() = runTest {
        reply(201, """{"success":true,"data":$item}""")
        val photo = Files.createTempFile("p", ".jpg").toFile().apply { writeBytes(byteArrayOf(1, 2, 3)) }
        val d = api.park("c-123456789", "Hi", photo)
        val req = server.takeRequest()
        val body = req.body!!.utf8()
        assertEquals("/api/remember", req.url.encodedPath)
        assertTrue(req.headers["Content-Type"]!!.startsWith("multipart/form-data"))
        assertTrue(body.contains("name=\"clientId\"") && body.contains("c-123456789"))
        assertTrue(body.contains("name=\"file\"; filename=\"Photo.jpg\""))
        assertEquals("c=1", req.headers["Cookie"])
        assertEquals("r1", d.id); assertEquals("Photo.jpg", d.files.single().name)
    }

    @Test fun deletingSomethingAlreadyGoneIsFine() = runTest {
        reply(404, """{"success":false,"error":"Not found"}""")
        api.deleteRemember("r1")
        assertEquals("DELETE", server.takeRequest().method)
    }

    @Test fun signedOutIsReported() = runTest {
        reply(401, """{"error":"Unauthorized"}""")
        try { api.rememberList(); throw AssertionError("expected sign-out") } catch (_: AuthExpiredException) {}
    }

    /** Against the real website running locally: -Dremember.live=<base url>|<session cookie> */
    @Test fun liveRoundTrip() = runBlocking {
        val live = System.getProperty("remember.live").orEmpty()
        assumeTrue(live.isNotEmpty())
        val (base, cookie) = live.split("|", limit = 2)
        val real = NotesApi(base.toHttpUrl(), OkHttpClient()) { cookie }
        val photo = Files.createTempFile("p", ".jpg").toFile().apply { writeBytes(File("src/test/resources/tiny.jpg").takeIf { it.exists() }?.readBytes() ?: byteArrayOf(-1, -40, -1, -39)) }
        val id = "live-" + System.nanoTime()
        val a = real.park(id, "From the phone", photo)
        val again = real.park(id, "From the phone", photo)
        assertEquals(a.id, again.id)
        assertArrayEquals(photo.readBytes(), real.rememberFile(a.id, a.files.single().id))
        assertEquals("Edited on the phone", real.editRemember(a.id, "Edited on the phone").text)
        assertTrue(real.rememberList().any { it.id == a.id && it.clientId == id })
        real.deleteRemember(a.id)
        real.deleteRemember(a.id)
        assertTrue(real.rememberList().none { it.id == a.id })
    }
}
