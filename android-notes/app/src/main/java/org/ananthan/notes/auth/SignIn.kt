package org.ananthan.notes.auth

import android.net.Uri
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.HttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.IOException
import java.util.Base64

/**
 * Google sign-in through the website: the browser signs in, the website hands back a one-time
 * code on `ananthannotes://auth`, and the app swaps it (with its PKCE verifier) for a session.
 */
class SignIn(
    private val baseUrl: HttpUrl,
    client: OkHttpClient,
    private val session: SessionStore,
    private val prefs: DataStore<Preferences>,
    private val cipher: Cipher,
) {
    private val noRedirects = client.newBuilder().followRedirects(false).followSslRedirects(false).build()
    private val verifierKey = stringPreferencesKey("pkce_verifier")

    /** URL to open in the browser. Remembers a fresh verifier for [complete]. */
    suspend fun startUrl(): Uri {
        val verifier = Pkce.verifier()
        prefs.edit { it[verifierKey] = Base64.getEncoder().encodeToString(cipher.encrypt(verifier.toByteArray())) }
        return Uri.parse(baseUrl.resolve("api/mobile-auth/bridge")!!.newBuilder()
            .addQueryParameter("to", "/notes")
            .addQueryParameter("app", "notes")
            .addQueryParameter("challenge", Pkce.challenge(verifier))
            .build().toString())
    }

    suspend fun complete(deepLink: Uri): Result<Unit> = runCatching {
        val code = deepLink.getQueryParameter("code")?.takeIf { it.length >= 16 } ?: throw IOException("No sign-in code")
        val sealed = prefs.data.first()[verifierKey] ?: throw IOException("Sign-in was not started from this app")
        val verifier = String(cipher.decrypt(Base64.getDecoder().decode(sealed)))
        prefs.edit { it.remove(verifierKey) }

        val cookie = withContext(Dispatchers.IO) {
            val url = baseUrl.resolve("api/mobile-auth/exchange")!!.newBuilder()
                .addQueryParameter("code", code)
                .addQueryParameter("verifier", verifier)
                .addQueryParameter("to", "/notes")
                .build()
            noRedirects.newCall(Request.Builder().url(url).get().build()).execute().use { res ->
                res.headers("Set-Cookie").map { it.substringBefore(';').trim() }
                    .firstOrNull { it.substringBefore('=').endsWith("next-auth.session-token") && it.substringAfter('=').isNotEmpty() }
            }
        } ?: throw IOException("The website did not accept the sign-in code")

        session.save(cookie, account(cookie))
    }

    private suspend fun account(cookie: String): String? = withContext(Dispatchers.IO) {
        runCatching {
            noRedirects.newCall(Request.Builder().url(baseUrl.resolve("api/auth/session")!!).header("Cookie", cookie).build()).execute().use { res ->
                Json.parseToJsonElement(res.body.string()).jsonObject["user"]?.jsonObject?.get("email")?.jsonPrimitive?.content
            }
        }.getOrNull()
    }
}

/** True for the link the website opens after Google sign-in (`ananthannotes://auth?...`). */
fun isAuthDeepLink(uri: Uri?): Boolean = uri?.scheme == "ananthannotes" && uri.host == "auth"
