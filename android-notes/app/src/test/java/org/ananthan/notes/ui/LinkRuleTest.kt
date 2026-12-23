package org.ananthan.notes.ui

import org.ananthan.notes.ui.editor.cleanLink
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class LinkRuleTest {
    @Test fun bareAddressGetsHttps() = assertEquals("https://ananthan.org/notes", cleanLink(" ananthan.org/notes "))
    @Test fun emailBecomesMailto() = assertEquals("mailto:sarah@example.com", cleanLink("sarah@example.com"))
    @Test fun webLinksKept() = assertEquals("http://x.test", cleanLink("http://x.test"))
    @Test fun scriptLinksRefused() = assertNull(cleanLink("javascript:alert(1)"))
    @Test fun spacesRefused() = assertNull(cleanLink("not a link"))
}
