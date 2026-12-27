package org.ananthan.notes.stocks

import org.ananthan.notes.ui.stocks.tradeForm
import org.ananthan.notes.ui.stocks.tradeFrom
import org.ananthan.notes.ui.stocks.tradeProblems
import org.ananthan.notes.ui.stocks.typedNumber
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.LocalDate

class TradeFormTest {
    private val today = LocalDate.parse("2026-12-24")
    private val bought = Txn("t1", "COST.NE", "buy", 100.0, 12.1, 4.5, "2023-03-01", "RRSP", "first one")
    private fun new(vararg with: Pair<String, String>) = tradeForm(null, "AAPL", "TFSA", today) + with

    @Test fun `opening a trade and saving it unchanged gives the same trade`() =
        assertEquals(TxnInput("COST.NE", "buy", 100.0, 12.1, 4.5, "2023-03-01", "RRSP", "first one"), tradeFrom(tradeForm(bought, null, null, today)))

    @Test fun `a new trade starts as a buy today in the portfolio on screen`() {
        val f = new()
        assertEquals(listOf("AAPL", "buy", "2026-12-24", "TFSA", ""), listOf(f["symbol"], f["type"], f["date"], f["account"], f["quantity"]))
        assertNull(tradeFrom(f))
    }

    @Test fun `what is missing is named`() {
        assertEquals(setOf("quantity", "price"), tradeProblems(new()).keys)
        assertEquals(setOf("symbol"), tradeProblems(new("symbol" to "", "quantity" to "2", "price" to "5")).keys)
        assertEquals(setOf("price"), tradeProblems(new("type" to "dividend")).keys)
        assertEquals(setOf("quantity"), tradeProblems(new("type" to "split")).keys)
    }

    @Test fun `fees that aren't a number stop the trade instead of counting as nothing`() {
        val f = new("quantity" to "2", "price" to "5", "fees" to "4.9.5")
        assertEquals(setOf("fees"), tradeProblems(f).keys)
        assertNull(tradeFrom(f))
        assertEquals(0.0, tradeFrom(f + ("fees" to ""))!!.fees, 0.0)
    }

    @Test fun `only what the kind of trade needs is sent`() {
        val typed = new("quantity" to "2", "price" to "30", "fees" to "1")
        assertEquals(0.0, tradeFrom(typed + ("type" to "dividend"))!!.quantity, 0.0)
        val split = tradeFrom(typed + ("type" to "split"))!!
        assertEquals(listOf(2.0, 0.0, 0.0), listOf(split.quantity, split.price, split.fees))
    }

    @Test fun `numbers as people type and paste them`() {
        assertEquals(1234.5, typedNumber("1,234.50")!!, 0.0)
        assertEquals(1234.0, typedNumber(" 1,234 ")!!, 0.0)
        assertEquals(12.5, typedNumber("12,5")!!, 0.0)
        assertEquals(12.0, typedNumber("$12")!!, 0.0)
        assertNull(typedNumber("twelve"))
        assertNull(typedNumber("NaN"))
    }
}
