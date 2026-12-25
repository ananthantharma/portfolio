package org.ananthan.notes.api

import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.OkHttpClient
import org.ananthan.notes.stocks.TxnInput
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test

class StocksApiTest {
    private val server = MockWebServer()
    private lateinit var api: NotesApi

    private fun ok(name: String) = server.enqueue(MockResponse.Builder().code(200)
        .body(javaClass.classLoader!!.getResource("api/$name.json")!!.readText()).build())
    private fun reply(code: Int, body: String) = server.enqueue(MockResponse.Builder().code(code).body(body).build())

    @Before fun setUp() { server.start(); api = NotesApi(server.url("/"), OkHttpClient()) { "c=1" } }
    @After fun tearDown() = server.close()

    @Test fun overviewReadsItemsTradesClosesAndFx() = runTest {
        ok("stocks")
        val o = api.stocks()
        val req = server.takeRequest()
        assertEquals("/api/stocks", req.url.encodedPath)
        assertEquals("c=1", req.headers["Cookie"])
        assertEquals(listOf("AAPL", "SHOP.TO", "NEW"), o.items.map { it.symbol })
        assertEquals(120.0, o.items[0].quote!!.c, 0.0)
        assertTrue(o.items[0].alerts.single().waitingToBeSeen)
        assertEquals(36, o.items[0].rating!!.total)
        assertNull(o.items[2].quote)
        assertEquals(2, o.transactions.size)
        assertEquals(119.5, o.closes["AAPL"]!![1].adjusted!!, 0.0)
        assertEquals(1.37, o.fx!!.usdcad, 0.0)
        assertTrue(o.market!!.isOpen)
    }

    @Test fun renameSendsFromToAndOnlyAGivenPortfolio() = runTest {
        reply(200, """{"moved":3,"symbol":"GOOGL"}""")
        val r = api.renameSymbol("GOOG", "GOOGL", null)
        assertEquals(3, r.moved); assertEquals("GOOGL", r.symbol)
        val req = server.takeRequest()
        assertEquals("POST", req.method); assertEquals("/api/stocks/rename", req.url.encodedPath)
        assertEquals("""{"from":"GOOG","to":"GOOGL"}""", req.body!!.utf8())
        reply(200, """{"moved":1,"symbol":"GOOGL"}""")
        api.renameSymbol("GOOG", "GOOGL", "")
        assertEquals("""{"from":"GOOG","to":"GOOGL","account":""}""", server.takeRequest().body!!.utf8())
    }

    @Test fun detailReadsMetricsAsNumbersEvenWhenText() = runTest {
        ok("stock-detail")
        val d = api.stock("SHOP.TO")
        assertEquals("/api/stocks/symbol/SHOP.TO", server.takeRequest().url.encodedPath)
        assertEquals(31.2, d.metric("peTTM")!!, 0.0)
        assertEquals(1.21, d.metric("beta")!!, 0.0)
        assertNull(d.metric("nope"))
        assertEquals(listOf("2026-12-19", "2026-12-22"), d.daily.map { it.date })
        assertEquals("below", d.alerts.single().direction)
        assertEquals("NASDAQ", d.profile.exchange)
    }

    @Test fun detailReadsFundamentalsTargetAndYears() = runTest {
        ok("stock-detail")
        val d = api.stock("SHOP.TO")
        assertEquals(mapOf("peTTM" to 31.2, "grossMargin" to 46.2), d.fundNumbers()) // text read as a number, nulls skipped
        assertEquals(3.91e11, d.financials.single().revenue!!, 0.0)
        assertEquals(250.5, d.target!!.mean!!, 0.0)
        assertEquals(38, d.target!!.analysts)
        assertEquals("USD", d.fundCurrency)
    }

    @Test fun writesSendWhatTheWebsiteExpects() = runTest {
        reply(201, """{"ok":true,"symbol":"MSFT"}"""); api.follow("msft", "Microsoft")
        reply(200, """{"ok":true}"""); api.unfollow("SHOP.TO", withTrades = true)
        reply(201, """{"transaction":{"id":"X9","symbol":"AAPL","type":"sell","quantity":1,"price":130,"fees":1,"date":"2026-12-22"}}""")
        val t = api.addTrade(TxnInput("AAPL", "sell", 1.0, 130.0, 1.0, "2026-12-22"))
        reply(200, """{"ok":true}"""); api.deleteTrade("X9")
        reply(201, """{"alert":{"id":"A9","direction":"above","price":150}}"""); api.addAlert("AAPL", "above", 150.0)
        reply(200, """{"ok":true}"""); api.changeAlert("AAPL", "A1", "seen")

        val follow = server.takeRequest()
        assertEquals("POST /api/stocks/follow", "${follow.method} ${follow.url.encodedPath}")
        assertEquals("MSFT", Json.parseToJsonElement(follow.body!!.utf8()).jsonObject["symbol"]!!.jsonPrimitive.content)
        val unfollow = server.takeRequest()
        assertEquals("DELETE /api/stocks/follow?symbol=SHOP.TO&trades=1", "${unfollow.method} ${unfollow.url.encodedPath}?${unfollow.url.encodedQuery}")
        val trade = server.takeRequest()
        assertEquals("POST /api/stocks/transactions", "${trade.method} ${trade.url.encodedPath}")
        assertEquals("sell", Json.parseToJsonElement(trade.body!!.utf8()).jsonObject["type"]!!.jsonPrimitive.content)
        assertEquals("X9", t.id)
        assertEquals("DELETE /api/stocks/transactions/X9", server.takeRequest().let { "${it.method} ${it.url.encodedPath}" })
        val alert = server.takeRequest()
        assertEquals("POST /api/stocks/alerts", "${alert.method} ${alert.url.encodedPath}")
        assertEquals(150.0, Json.parseToJsonElement(alert.body!!.utf8()).jsonObject["price"]!!.jsonPrimitive.content.toDouble(), 0.0)
        val seen = server.takeRequest()
        assertEquals("PATCH /api/stocks/alerts", "${seen.method} ${seen.url.encodedPath}")
        assertEquals("seen", Json.parseToJsonElement(seen.body!!.utf8()).jsonObject["action"]!!.jsonPrimitive.content)
    }

    @Test fun searchAndRefresh() = runTest {
        reply(200, """{"results":[{"symbol":"SHOP","name":"Shopify Inc","type":"Common Stock"},{"symbol":"SHOP.TO","name":"Shopify Inc","type":"EQUITY","exchange":"TSX"}]}""")
        assertEquals(listOf("SHOP", "SHOP.TO"), api.searchStocks("shop").map { it.symbol })
        assertEquals("q=shop", server.takeRequest().url.encodedQuery)
        reply(200, """{"skipped":true,"result":{"ok":true,"at":"2026-12-22T15:00:00.000Z","updated":3}}""")
        assertEquals(3, api.refreshPrices(auto = true)!!.updated)
        assertEquals("""{"auto":true}""", server.takeRequest().body!!.utf8())
    }

    @Test fun refusalsCarryTheWebsitesMessage() = runTest {
        reply(403, """{"error":"You do not have access to this feature."}""")
        try { api.stocks(); fail() } catch (e: ApiException) { assertEquals(403, e.code); assertEquals("You do not have access to this feature.", e.message) }
        reply(400, """{"error":"You held 2 shares of AAPL on 2026-12-22."}""")
        try { api.addTrade(TxnInput("AAPL", "sell", 5.0, 1.0, 0.0, "2026-12-22")); fail() } catch (e: ApiException) { assertEquals("You held 2 shares of AAPL on 2026-12-22.", e.message) }
        reply(401, """{"error":"Unauthorized"}""")
        try { api.stocks(); fail() } catch (_: AuthExpiredException) {}
        reply(429, """{"error":"Prices were updated less than a minute ago.","result":{"at":"x"}}""")
        try { api.refreshPrices(auto = false); fail() } catch (e: ApiException) { assertEquals(429, e.code) }
    }
}
