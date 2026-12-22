package org.ananthan.notes.auth

import android.net.Uri
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class AuthLinkTest {
    @Test
    fun recognisesOnlyTheNotesAuthLink() {
        assertTrue(isAuthDeepLink(Uri.parse("ananthannotes://auth?code=abc")))
        assertFalse(isAuthDeepLink(Uri.parse("ananthanworkspace://auth?code=abc")))
        assertFalse(isAuthDeepLink(Uri.parse("ananthannotes://other?code=abc")))
        assertFalse(isAuthDeepLink(null))
    }
}
