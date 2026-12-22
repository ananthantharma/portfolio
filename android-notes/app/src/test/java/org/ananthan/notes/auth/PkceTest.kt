package org.ananthan.notes.auth

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class PkceTest {
    @Test
    fun challengeMatchesRfc7636Vector() {
        assertEquals("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM", Pkce.challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"))
    }

    @Test
    fun verifierIs43UrlSafeCharsAndRandom() {
        val v = Pkce.verifier()
        assertEquals(43, v.length)
        assertTrue(v.matches(Regex("^[A-Za-z0-9_-]{43}$")))
        assertNotEquals(v, Pkce.verifier())
        assertTrue(Pkce.challenge(v).matches(Regex("^[A-Za-z0-9_-]{43}$")))
    }
}
