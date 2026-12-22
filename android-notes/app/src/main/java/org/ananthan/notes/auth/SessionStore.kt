package org.ananthan.notes.auth

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.first
import java.util.Base64

enum class SessionState { NeverSignedIn, SignedIn, Expired }

/**
 * The website session cookie, kept encrypted on disk and in memory for requests.
 * Never logged. The account email is not secret and is stored as is.
 */
class SessionStore(private val prefs: DataStore<Preferences>, private val cipher: Cipher) {
    private val sessionKey = stringPreferencesKey("session")
    private val accountKey = stringPreferencesKey("account")
    private val everKey = stringPreferencesKey("ever_signed_in")

    @Volatile private var cached: String? = null
    private val _state = MutableStateFlow(SessionState.NeverSignedIn)
    private val _account = MutableStateFlow<String?>(null)
    val state: StateFlow<SessionState> = _state
    val account: StateFlow<String?> = _account

    /** Cookie header value (`name=value`) for API calls, or null when signed out. */
    fun cookie(): String? = cached

    suspend fun load() {
        val p = prefs.data.first()
        _account.value = p[accountKey]
        cached = p[sessionKey]?.let { sealed ->
            runCatching { String(cipher.decrypt(Base64.getDecoder().decode(sealed)), Charsets.UTF_8) }.getOrNull()
        }
        _state.value = when {
            cached != null -> SessionState.SignedIn
            p[everKey] != null || p[sessionKey] != null -> SessionState.Expired
            else -> SessionState.NeverSignedIn
        }
    }

    suspend fun save(cookie: String, account: String?) {
        val sealed = Base64.getEncoder().encodeToString(cipher.encrypt(cookie.toByteArray(Charsets.UTF_8)))
        prefs.edit {
            it[sessionKey] = sealed
            it[everKey] = "1"
            if (account != null) it[accountKey] = account
        }
        cached = cookie
        if (account != null) _account.value = account
        _state.value = SessionState.SignedIn
    }

    /** The website refused the session: forget it, keep notes and the account name. */
    suspend fun markExpired() {
        prefs.edit { it.remove(sessionKey) }
        cached = null
        _state.value = SessionState.Expired
    }

    suspend fun clear() {
        prefs.edit { it.remove(sessionKey); it.remove(accountKey); it.remove(everKey) }
        cached = null
        _account.value = null
        _state.value = SessionState.NeverSignedIn
    }
}
