package org.ananthan.notes.ui

import org.ananthan.notes.remember.ParkedItem
import org.ananthan.notes.ui.remember.matches
import org.junit.Assert.assertEquals
import org.junit.Test

class ParkedSearchTest {
    private fun item(text: String) = ParkedItem(id = text, text = text, imagePath = null, createdAt = 0)

    @Test fun findsEveryWordAnywhereInAnyOrder() {
        val all = listOf("Ask Priya about the paper order", "Paper towels", "Call the bank").map(::item)
        assertEquals(listOf("Ask Priya about the paper order", "Paper towels"), all.filter { it.matches(" PAPER ") }.map { it.text })
        assertEquals(listOf("Ask Priya about the paper order"), all.filter { it.matches("order paper") }.map { it.text })
        assertEquals(3, all.count { it.matches("  ") })
    }
}
