package org.ananthan.notes.ui

import org.ananthan.notes.ui.common.Tab
import org.junit.Assert.assertEquals
import org.junit.Test

class TabOrderTest {
    @Test fun stocksIsAtTheLeftAndTasksAtTheRight() {
        assertEquals(listOf("Stocks", "Invoices", "Bookmarks", "Contacts", "Notes", "Remember", "Tasks"), Tab.entries.map { it.label })
    }
}
