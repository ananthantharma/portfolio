package org.ananthan.notes.stocks

import org.ananthan.notes.ui.stocks.axisMoney
import org.ananthan.notes.ui.stocks.chartTicks
import org.ananthan.notes.ui.stocks.gainWords
import org.ananthan.notes.ui.stocks.levelOf
import org.junit.Assert.assertEquals
import org.junit.Test

class ChartsTest {
    @Test fun `lines behind a chart stand at clean numbers inside it`() {
        assertEquals(listOf(0.0, 50.0, 100.0), chartTicks(0.0, 100.0))
        assertEquals(listOf(25_000.0, 30_000.0, 35_000.0), chartTicks(24_000.0, 37_900.0))
        assertEquals(listOf(-1000.0, 0.0, 1000.0, 2000.0), chartTicks(-1200.0, 2000.0))
        assertEquals(1, chartTicks(5.0, 5.0).size)
        for ((lo, hi) in listOf(0.13 to 0.94, 171.2 to 171.9, 1.0e6 to 9.7e6, -31.0 to -2.0)) {
            val t = chartTicks(lo, hi)
            assert(t.size in 1..4 && t.all { it in lo..hi }) { "$lo..$hi gave $t" }
        }
    }

    @Test fun `amounts beside a chart are short, all written the same way`() {
        assertEquals(listOf("C$0", "C$10K", "C$20K"), listOf(0.0, 10_000.0, 20_000.0).map { axisMoney(it, 20_000.0, "CAD") })
        assertEquals("−$2.5K", axisMoney(-2500.0, 10_000.0, "USD"))
        assertEquals("$2,500", axisMoney(2500.0, 5000.0, "USD"))
        assertEquals("$12.50", axisMoney(12.5, 20.0, "USD"))
        assertEquals("$1.5M", axisMoney(1_500_000.0, 2_000_000.0, "USD"))
    }

    @Test fun `the highest is on top, the lowest at the bottom, both with a little air`() {
        assertEquals(4f, levelOf(10.0, 0.0, 10.0, 100f), 0.01f)
        assertEquals(96f, levelOf(0.0, 0.0, 10.0, 100f), 0.01f)
        assertEquals(50f, levelOf(5.0, 0.0, 10.0, 100f), 0.01f)
    }

    @Test fun `a value that never changed runs through the middle`() = assertEquals(50f, levelOf(7.0, 7.0, 7.0, 100f), 0.01f)

    @Test fun `up, down or no change is said in words`() {
        assertEquals("up C$12.30", gainWords(12.3, "CAD"))
        assertEquals("down $4.00", gainWords(-4.0, "USD"))
        assertEquals("no change", gainWords(0.0, "CAD"))
        assertEquals("no change", gainWords(-0.001, "CAD"))
    }
}
