package org.ananthan.notes.ui

import org.ananthan.notes.data.NotebookEntity
import org.ananthan.notes.ui.home.kindLabel
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class HomeLabelsTest {
    private fun label(name: String, kind: String?) = kindLabel(NotebookEntity("N", name, "#000000", null, kind = kind))

    @Test fun aSpecialNotebookSaysWhatItHoldsUnlessItsNameDoes() {
        assertEquals("Vendor", label("Suppliers", "vendor"))
        assertNull(label("Vendors", "vendor"))
        assertNull(label("My people", "people"))
        assertNull(label("Work", "standard")); assertNull(label("Work", null))
    }
}
