package org.ananthan.notes.auth

import androidx.datastore.preferences.core.stringPreferencesKey
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Test

class SessionStoreTest {
    @Test
    fun storesOnlyCiphertextAndReloads() = runTest {
        val scope1 = CoroutineScope(SupervisorJob())
        val (prefs, file) = testPrefs(scope = scope1)
        val store = SessionStore(prefs, FakeCipher())
        store.save("__Secure-next-auth.session-token=abc", "me@example.test")
        val raw = prefs.data.first()[stringPreferencesKey("session")]!!
        assertFalse(raw.contains("abc"))
        assertFalse(raw.contains("session-token"))
        scope1.cancel()

        val (prefs2, _) = testPrefs(file)
        val reopened = SessionStore(prefs2, FakeCipher())
        reopened.load()
        assertEquals("__Secure-next-auth.session-token=abc", reopened.cookie())
        assertEquals(SessionState.SignedIn, reopened.state.value)
        assertEquals("me@example.test", reopened.account.value)
    }

    @Test
    fun neverSignedInStartsThatWay() = runTest {
        val store = SessionStore(testPrefs().first, FakeCipher())
        store.load()
        assertNull(store.cookie())
        assertEquals(SessionState.NeverSignedIn, store.state.value)
    }

    @Test
    fun expiredForgetsCookieButRemembersAccount() = runTest {
        val store = SessionStore(testPrefs().first, FakeCipher())
        store.save("c=1", "me@example.test")
        store.markExpired()
        assertNull(store.cookie())
        assertEquals(SessionState.Expired, store.state.value)
        assertEquals("me@example.test", store.account.value)
    }

    @Test
    fun clearForgetsEverything() = runTest {
        val store = SessionStore(testPrefs().first, FakeCipher())
        store.save("c=1", "me@example.test")
        store.clear()
        assertNull(store.cookie())
        assertEquals(SessionState.NeverSignedIn, store.state.value)
        assertNull(store.account.value)
    }

    @Test
    fun unreadableStoredValueCountsAsSignedOut() = runTest {
        val (prefs, _) = testPrefs()
        SessionStore(prefs, FakeCipher()).save("c=1", null)
        val broken = SessionStore(prefs, object : Cipher {
            override fun encrypt(plain: ByteArray) = plain
            override fun decrypt(sealed: ByteArray): ByteArray = throw java.security.GeneralSecurityException("key gone")
        })
        broken.load()
        assertNull(broken.cookie())
        assertEquals(SessionState.Expired, broken.state.value)
    }
}
