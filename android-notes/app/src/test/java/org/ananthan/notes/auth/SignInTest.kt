package org.ananthan.notes.auth

import android.net.Uri
import kotlinx.coroutines.test.runTest
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.OkHttpClient
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class SignInTest {
    private val server = MockWebServer()
    private lateinit var store: SessionStore
    private lateinit var signIn: SignIn

    @Before
    fun setUp() {
        server.start()
        val (prefs, _) = testPrefs()
        store = SessionStore(prefs, FakeCipher())
        signIn = SignIn(server.url("/"), OkHttpClient(), store, prefs, FakeCipher())
    }

    @After
    fun tearDown() = server.close()

    private fun session() = MockResponse.Builder().code(200).body("""{"user":{"email":"me@example.test"}}""").build()

    @Test
    fun startUrlAsksForNotesAppWithChallenge() = runTest {
        val url = signIn.startUrl()
        assertEquals("/api/mobile-auth/bridge", url.path)
        assertEquals("notes", url.getQueryParameter("app"))
        assertEquals("/notes", url.getQueryParameter("to"))
        assertTrue(url.getQueryParameter("challenge")!!.matches(Regex("^[A-Za-z0-9_-]{43}$")))
    }

    @Test
    fun completeSavesSessionCookieAndSendsVerifier() = runTest {
        val challenge = signIn.startUrl().getQueryParameter("challenge")!!
        server.enqueue(MockResponse.Builder().code(307).addHeader("Location", "/notes")
            .addHeader("Set-Cookie", "__Secure-next-auth.session-token=abc; Path=/; HttpOnly; Secure; SameSite=Lax").build())
        server.enqueue(session())
        val result = signIn.complete(Uri.parse("ananthannotes://auth?code=0123456789abcdef0123&to=%2Fnotes"))
        assertTrue(result.isSuccess)
        val req = server.takeRequest()
        assertEquals("/api/mobile-auth/exchange", req.url.encodedPath)
        assertEquals("0123456789abcdef0123", req.url.queryParameter("code"))
        assertEquals(challenge, Pkce.challenge(req.url.queryParameter("verifier")!!))
        assertEquals("__Secure-next-auth.session-token=abc", store.cookie())
        assertEquals("me@example.test", store.account.value)
        assertEquals(SessionState.SignedIn, store.state.value)
    }

    @Test
    fun refusedCodeSavesNothing() = runTest {
        signIn.startUrl()
        server.enqueue(MockResponse.Builder().code(307).addHeader("Location", "/login?error=InvalidMobileCode").build())
        val result = signIn.complete(Uri.parse("ananthannotes://auth?code=0123456789abcdef0123"))
        assertTrue(result.isFailure)
        assertNull(store.cookie())
    }

    @Test
    fun deepLinkWithoutCodeFails() = runTest {
        assertTrue(signIn.complete(Uri.parse("ananthannotes://auth?to=/notes")).isFailure)
        assertEquals(0, server.requestCount)
    }

    @Test
    fun deepLinkWithoutStartedSignInFails() = runTest {
        assertTrue(signIn.complete(Uri.parse("ananthannotes://auth?code=0123456789abcdef0123")).isFailure)
        assertEquals(0, server.requestCount)
    }
}
