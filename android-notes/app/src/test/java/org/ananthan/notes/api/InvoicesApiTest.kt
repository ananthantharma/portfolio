package org.ananthan.notes.api

import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.OkHttpClient
import org.ananthan.notes.invoices.InvoiceFields
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test

class InvoicesApiTest {
    private val server = MockWebServer()
    private lateinit var api: NotesApi

    private fun reply(code: Int, body: String) = server.enqueue(MockResponse.Builder().code(code).body(body).build())
    private fun body() = Json.parseToJsonElement(server.takeRequest().body!!.utf8()).jsonObject

    @Before fun setUp() { server.start(); api = NotesApi(server.url("/"), OkHttpClient()) { "c=1" } }
    @After fun tearDown() = server.close()

    @Test fun aPageAsksForTheYearSearchAndPlace() = runTest {
        reply(200, """{"success":true,"total":45,"next":60,"data":[{"_id":"i1","userEmail":"a@x.test","vendorName":"Maple Hydro","amount":142.18,"tax":18.48,
            "currency":"CAD","category":"Utilities","status":"Paid","date":"2026-03-04T00:00:00.000Z","hasThumb":true,"hasPicture":true,
            "drive":{"id":"d1","webViewLink":"https://drive.google.com/file/d/d1/view"},"createdAt":"2026-03-05T10:00:00.000Z","updatedAt":"2026-03-05T10:00:00.000Z"}]}""")
        val page = api.invoices("2026", "maple hydro", 30, 30)
        val req = server.takeRequest()
        assertEquals("/api/invoices", req.url.encodedPath)
        assertEquals("2026", req.url.queryParameter("year"))
        assertEquals("maple hydro", req.url.queryParameter("q"))
        assertEquals("30", req.url.queryParameter("offset"))
        assertEquals("30", req.url.queryParameter("limit"))
        assertEquals("c=1", req.headers["Cookie"])
        assertEquals(45, page.total); assertEquals(60, page.next)
        val inv = page.data.single()
        assertEquals("i1", inv.id); assertEquals(142.18, inv.amount!!, 0.0); assertTrue(inv.hasThumb)
        assertEquals("d1", inv.drive!!.id)
    }

    @Test fun allYearsAndNoSearchSendNeither() = runTest {
        reply(200, """{"success":true,"total":0,"next":null,"data":[]}""")
        val page = api.invoices(null, " ", 0, 30)
        val req = server.takeRequest()
        assertNull(req.url.queryParameter("year")); assertNull(req.url.queryParameter("q"))
        assertNull(page.next)
    }

    @Test fun theSummaryReadsYearsTotalsCategoriesAndStatuses() = runTest {
        reply(200, """{"success":true,"years":[{"year":"2026","count":3,"amount":300.5,"tax":12},{"year":"2025","count":1,"amount":20,"tax":0}],
            "total":{"count":3,"amount":300.5,"tax":12},"categories":[{"category":"Utilities","count":2,"amount":250}],"statuses":{"Paid":2,"Pending":1,"Overdue":0}}""")
        val s = api.invoiceSummary("2026")
        assertEquals("2026", server.takeRequest().url.queryParameter("year"))
        assertEquals(listOf("2026", "2025"), s.years.map { it.year })
        assertEquals(300.5, s.total.amount, 0.0)
        assertEquals("Utilities", s.categories.single().category)
        assertEquals(1, s.statuses["Pending"])
    }

    @Test fun scanningSendsThePictureAndReadsLooseValues() = runTest {
        reply(200, """{"success":true,"data":{"vendorName":"Lakeside Grocer","amount":"42.10","tax":null,"date":"2026-04-03","category":"Groceries","currency":"cad"}}""")
        val f = api.scanInvoice(byteArrayOf(1, 2, 3))
        val req = server.takeRequest()
        assertEquals("/api/invoices/scan", req.url.encodedPath)
        val sent = req.body!!.utf8()
        assertTrue(sent.contains("name=\"file\"")); assertTrue(sent.contains("image/jpeg"))
        assertEquals(InvoiceFields(vendorName = "Lakeside Grocer", amount = "42.10", date = "2026-04-03", category = "Groceries", currency = "CAD"), f)
    }

    @Test fun addingSendsTheFieldsThePreviewAndTheDriveFile() = runTest {
        reply(201, """{"success":true,"data":{"_id":"n1","vendorName":"Lakeside Grocer","amount":42.1,"status":"Pending","hasThumb":true,"hasPicture":true}}""")
        val inv = api.addInvoice(InvoiceFields(vendorName = "Lakeside Grocer", amount = "42.10", tax = ""), byteArrayOf(9, 9),
            DriveFile("d7", "Invoice.jpg", "image/jpeg", "https://drive.google.com/file/d/d7/view"))
        val req = server.takeRequest()
        assertEquals("POST", req.method); assertEquals("/api/invoices", req.url.encodedPath)
        val b = Json.parseToJsonElement(req.body!!.utf8()).jsonObject
        assertEquals("Lakeside Grocer", b["vendorName"]!!.jsonPrimitive.content)
        assertEquals("42.10", b["amount"]!!.jsonPrimitive.content)
        assertEquals("null", b["tax"].toString())
        assertEquals("data:image/jpeg;base64,CQk=", b["thumb"]!!.jsonPrimitive.content)
        assertEquals("d7", b["drive"]!!.jsonObject["id"]!!.jsonPrimitive.content)
        assertEquals("n1", inv.id)
    }

    @Test fun editingAndDeletingNameTheInvoice() = runTest {
        reply(200, """{"success":true,"data":{"_id":"i1","vendorName":"Renamed","status":"Paid"}}""")
        reply(200, """{"success":true}""")
        assertEquals("Renamed", api.editInvoice("i1", InvoiceFields(vendorName = "Renamed", status = "Paid")).vendorName)
        val put = server.takeRequest()
        assertEquals("PUT", put.method); assertEquals("/api/invoices/i1", put.url.encodedPath)
        assertEquals("Paid", Json.parseToJsonElement(put.body!!.utf8()).jsonObject["status"]!!.jsonPrimitive.content)
        api.deleteInvoice("i1")
        val del = server.takeRequest()
        assertEquals("DELETE", del.method); assertEquals("/api/invoices/i1", del.url.encodedPath)
    }

    @Test fun aPreviewIsItsBytesOrNothing() = runTest {
        server.enqueue(MockResponse.Builder().code(200).body(okio.Buffer().write(byteArrayOf(-1, -40, 7))).build())
        reply(404, "")
        assertArrayEquals(byteArrayOf(-1, -40, 7), api.invoiceThumb("i1", "2026-03-05T10:00:00.000Z"))
        val req = server.takeRequest()
        assertEquals("/api/invoices/i1/thumb", req.url.encodedPath)
        assertEquals("2026-03-05T10:00:00.000Z", req.url.queryParameter("v"))
        assertNull(api.invoiceThumb("i2", "x"))
    }

    @Test fun aRefusalShowsTheWebsitesReason() = runTest {
        reply(403, """{"success":false,"error":"Reading invoices with AI is not turned on for your account."}""")
        try { api.scanInvoice(byteArrayOf(1)); fail() } catch (e: ApiException) {
            assertEquals(403, e.code); assertEquals("Reading invoices with AI is not turned on for your account.", e.message)
        }
    }
}
