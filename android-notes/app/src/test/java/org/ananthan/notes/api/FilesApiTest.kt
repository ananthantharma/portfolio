package org.ananthan.notes.api

import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.OkHttpClient
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class FilesApiTest {
    private val server = MockWebServer()
    private lateinit var api: NotesApi
    private fun reply(code: Int, body: String) = server.enqueue(MockResponse.Builder().code(code).body(body).build())
    private fun body() = server.takeRequest().let { it to it.body!!.utf8() }

    @Before fun setUp() { server.start(); api = NotesApi(server.url("/"), OkHttpClient()) { "c=1" } }
    @After fun tearDown() = server.close()

    @Test fun captureSendsTextAndPictureAndReadsOneTask() = runTest {
        reply(200, """{"success":true,"data":{"title":"Follow Up: Sarah to send the SOW","emailSubject":"SOW","followUp":true,
            "notes":"Waiting on the revised SOW.","priority":"High","dueDate":"2026-12-24","category":"Vendor","subtasks":["Get SOW"]}}""")
        val d = api.captureTask("Hi Sarah, please send the SOW", "QUJD", "image/jpeg")
        val (req, text) = body()
        assertEquals("/api/gemini/task-capture", req.url.encodedPath)
        val sent = Json.parseToJsonElement(text).jsonObject
        assertEquals("Hi Sarah, please send the SOW", sent["text"]!!.jsonPrimitive.content)
        assertEquals("QUJD", sent["image"]!!.jsonObject["data"]!!.jsonPrimitive.content)
        assertEquals("image/jpeg", sent["image"]!!.jsonObject["mimeType"]!!.jsonPrimitive.content)
        assertEquals("Follow Up: Sarah to send the SOW", d.title)
        assertEquals("High", d.priority); assertEquals("2026-12-24", d.dueDate); assertEquals(listOf("Get SOW"), d.subtasks)
        assertEquals("Waiting on the revised SOW.", d.notes)
    }

    @Test fun captureWithoutPictureSendsNoImage() = runTest {
        reply(200, """{"success":true,"data":{"title":"Pay invoice","notes":"","priority":"None","dueDate":null,"subtasks":[]}}""")
        api.captureTask("pay the invoice", null, null)
        val sent = Json.parseToJsonElement(body().second).jsonObject
        assertNull(sent["image"])
    }

    @Test fun driveUploadStartsThenSendsPieces() = runTest {
        reply(200, """{"success":true,"uploadUrl":"https://www.googleapis.com/upload/drive/v3/files?upload_id=u1"}""")
        reply(200, """{"success":true,"status":308}""")
        reply(200, """{"success":true,"status":200,"file":{"id":"F123456","name":"scan.pdf","mimeType":"application/pdf","webViewLink":"https://drive.google.com/file/d/F123456/view"}}""")
        val url = api.startDriveUpload("scan.pdf", "application/pdf", 5, DriveFolder.Tasks)
        val (start, startBody) = body()
        assertEquals("/api/drive/files", start.url.encodedPath)
        val s = Json.parseToJsonElement(startBody).jsonObject
        assertEquals("initiate", s["action"]!!.jsonPrimitive.content)
        assertEquals("Portfolio Task Attachments", s["folderName"]!!.jsonPrimitive.content)
        assertEquals(5, s["size"]!!.jsonPrimitive.content.toInt())

        assertNull(api.sendDrivePiece(url, byteArrayOf(1, 2, 3), 0, 5))
        val (piece, pieceBody) = body()
        assertTrue(piece.headers["Content-Type"]!!.startsWith("multipart/form-data"))
        assertTrue(pieceBody.contains("upload_chunk"))
        assertTrue(pieceBody.contains("bytes 0-2/5"))
        assertTrue(pieceBody.contains("upload_id=u1"))
        val done = api.sendDrivePiece(url, byteArrayOf(4, 5), 3, 5)!!
        assertTrue(body().second.contains("bytes 3-4/5"))
        assertEquals("F123456", done.id); assertEquals("https://drive.google.com/file/d/F123456/view", done.webViewLink)
    }

    @Test fun driveNotConnectedIsSaidPlainly() = runTest {
        reply(401, """{"error":"Unauthorized"}""")
        try { api.startDriveUpload("a.txt", "text/plain", 1, DriveFolder.Pages); throw AssertionError() } catch (e: DriveNotConnectedException) { }
    }

    @Test fun fileGoesOnATask() = runTest {
        reply(200, """{"success":true,"data":{"_id":"T1","title":"x","attachments":[{"_id":"A1","name":"scan.pdf","type":"application/pdf","size":5,"fileId":"F123456","webViewLink":"https://drive.google.com/file/d/F123456/view","storageType":"drive"}]}}""")
        val t = api.attachToTask("T1", DriveFile("F123456", "scan.pdf", "application/pdf", "https://drive.google.com/file/d/F123456/view"), 5)
        val (req, text) = body()
        assertEquals("/api/todos/T1/attachments", req.url.encodedPath)
        val s = Json.parseToJsonElement(text).jsonObject
        assertEquals("F123456", s["fileId"]!!.jsonPrimitive.content); assertEquals("scan.pdf", s["name"]!!.jsonPrimitive.content)
        assertEquals("A1", t.attachments.single()._id)
        reply(200, """{"success":true,"data":{"_id":"T1","title":"x","attachments":[]}}""")
        api.removeTaskFile("T1", "A1")
        val del = server.takeRequest()
        assertEquals("DELETE", del.method); assertEquals("A1", del.url.queryParameter("attachmentId"))
    }

    @Test fun pageFilesListAddAndRemove() = runTest {
        reply(200, """{"success":true,"data":[{"_id":"N1","filename":"plan.docx","contentType":"application/msword","size":2048,"storageType":"drive","fileId":"F9","webViewLink":"https://drive.google.com/file/d/F9/view","createdAt":"2026-12-20T10:00:00Z"},
            {"_id":"N2","filename":"old.png","contentType":"image/png","size":10,"storageType":"local","createdAt":"2026-01-01T00:00:00Z"}]}""")
        val files = api.pageFiles("P1")
        assertEquals("/api/notes/pages/P1/attachments", server.takeRequest().url.encodedPath)
        assertEquals(listOf("plan.docx", "old.png"), files.map { it.filename })

        reply(201, """{"success":true,"data":{"_id":"N3","filename":"scan.pdf","contentType":"application/pdf","size":5,"storageType":"drive","webViewLink":"https://drive.google.com/file/d/F1/view"}}""")
        val added = api.attachToPage("P1", DriveFile("F1", "scan.pdf", "application/pdf", "https://drive.google.com/file/d/F1/view"), 5)
        val (req, text) = body()
        assertEquals("/api/attachments", req.url.encodedPath)
        assertTrue(text.contains("name=\"pageId\"") && text.contains("P1") && text.contains("name=\"storageType\"") && text.contains("drive"))
        assertTrue(text.contains("name=\"fileId\"") && text.contains("F1"))
        assertEquals("N3", added._id)

        reply(200, """{"success":true,"message":"Attachment deleted"}""")
        api.removePageFile("N3")
        val del = server.takeRequest()
        assertEquals("DELETE", del.method); assertEquals("/api/attachments/N3", del.url.encodedPath)
    }
}
