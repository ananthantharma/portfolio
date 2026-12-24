package org.ananthan.notes.records

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ContactReaderTest {
    @Test fun readsTheFieldsEvenInsideACodeBlock() {
        val f = parseContactReply("Here you go:\n```json\n{\"name\":\"Priya Shah\",\"company\":\"Acme\",\"phone\":\"+1 416 555 0101\",\"email\":\"priya@acme.test\",\"notes\":\"Met at the expo\"}\n```")!!
        assertEquals("Priya Shah", f.str("name")); assertEquals("Acme", f.str("company"))
        assertEquals("+1 416 555 0101", f.str("phone")); assertEquals("priya@acme.test", f.str("email")); assertEquals("Met at the expo", f.str("notes"))
    }

    @Test fun roleAndDepartmentSnapToTheWebsitesListsOrAreLeftOut() {
        val f = parseContactReply("""{"name":"A","position":"director","department":"Made-up team","type":"internal"}""")!!
        assertEquals("Director", f.str("position"))
        assertNull(f.str("department"))
        assertEquals("Internal", f.str("type"))
        val g = parseContactReply("""{"name":"B","type":"Partner","department":"${CONTACT_DEPARTMENTS.first()}"}""")!!
        assertNull(g.str("type")); assertEquals(CONTACT_DEPARTMENTS.first(), g.str("department"))
    }

    @Test fun blanksAndUnknownFieldsAreDropped() {
        val f = parseContactReply("""{"name":"  Sam  ","company":"","phone":null,"password":"x","age":42}""")!!
        assertEquals(setOf("name"), f.keys); assertEquals("Sam", f.str("name"))
    }

    @Test fun nothingUsefulIsNull() {
        assertNull(parseContactReply("I couldn't see any contact details."))
        assertNull(parseContactReply("""{"name":"","company":""}"""))
        assertNull(parseContactReply("{not json"))
    }

    @Test fun thePromptCarriesTheTextAndTheWebsitesLists() {
        val p = contactPrompt("Priya Shah | Director, Acme")
        assertTrue(p.contains("Priya Shah | Director, Acme"))
        assertTrue(p.contains("Director")); assertTrue(p.contains(CONTACT_DEPARTMENTS.last()))
        val shot = contactPrompt(null)
        assertTrue(shot.contains("screenshot")); assertFalse(shot.contains("Text:"))
    }
}
