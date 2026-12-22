package org.ananthan.notes

import android.app.Application
import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.preferencesDataStore
import androidx.room.Room
import org.ananthan.notes.data.NotesDb
import org.ananthan.notes.data.NotesRepository
import org.ananthan.notes.data.TabFiles
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import org.ananthan.notes.api.NotesApi
import org.ananthan.notes.auth.Cipher
import org.ananthan.notes.auth.KeystoreCipher
import org.ananthan.notes.auth.SessionStore
import org.ananthan.notes.auth.SignIn
import java.util.concurrent.TimeUnit

private val Context.prefs: DataStore<Preferences> by preferencesDataStore(name = "notes_prefs")

/** Application entry point; owns the app-wide [AppContainer] (manual dependency wiring). */
class NotesApp : Application() {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this, prefs)
        container.appScope.launch { container.session.load() }
    }
}

/** Holds the app's long-lived objects. */
class AppContainer(val app: Application, val prefs: DataStore<Preferences>) {
    val appScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    val baseUrl = BuildConfig.BASE_URL.toHttpUrl()

    /** No request/response logging in any build: requests carry the session cookie. */
    val http: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .build()

    /** Keystore key created on first use (not at app start, so tests and cold starts stay fast). */
    private val cipher: Cipher = object : Cipher {
        private val keystore by lazy { KeystoreCipher() }
        override fun encrypt(plain: ByteArray) = keystore.encrypt(plain)
        override fun decrypt(sealed: ByteArray) = keystore.decrypt(sealed)
    }
    val session = SessionStore(prefs, cipher)
    val api = NotesApi(baseUrl, http) { session.cookie() }
    val signIn = SignIn(baseUrl, http, session, prefs, cipher)
    val db: NotesDb by lazy { Room.databaseBuilder(app, NotesDb::class.java, "notes.db").build() }
    val files = TabFiles(File(app.filesDir, "tabs"))
    val repo by lazy { NotesRepository(db, files, api) }
}
