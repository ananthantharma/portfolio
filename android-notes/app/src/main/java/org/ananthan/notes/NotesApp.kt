package org.ananthan.notes

import android.app.ActivityManager
import android.app.Application
import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.preferencesDataStore
import androidx.room.Room
import java.io.File
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import org.ananthan.notes.api.NotesApi
import org.ananthan.notes.auth.Cipher
import org.ananthan.notes.auth.KeystoreCipher
import org.ananthan.notes.auth.SessionStore
import org.ananthan.notes.auth.SignIn
import org.ananthan.notes.data.NotesDb
import org.ananthan.notes.data.NotesRepository
import org.ananthan.notes.data.TabFiles
import org.ananthan.notes.net.Connectivity
import org.ananthan.notes.sync.SyncEngine
import org.ananthan.notes.sync.SyncReport
import org.ananthan.notes.sync.SyncWorker
import org.ananthan.notes.ui.settings.Appearance
import org.ananthan.notes.ui.settings.AppearancePrefs
import org.ananthan.notes.ui.settings.tellAndroid

private val Context.prefs: DataStore<Preferences> by preferencesDataStore(name = "notes_prefs")

/** Application entry point; owns the app-wide [AppContainer] (manual dependency wiring). */
class NotesApp : Application() {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this, prefs)
        container.appScope.launch {
            container.session.load()
            container.appearance.value = container.appearancePrefs.flow.first()
            container.ready.value = true
            launch { container.appearancePrefs.flow.collect { container.appearance.value = it; it.look.tellAndroid(this@NotesApp) } }
            container.requestSync()
        }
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
    val db: NotesDb by lazy { Room.databaseBuilder(app, NotesDb::class.java, "notes.db").addMigrations(*NotesDb.MIGRATIONS).build() }
    val files = TabFiles(File(app.filesDir, "tabs"))
    val repo by lazy { NotesRepository(db, files, api) }
    val tasks by lazy { org.ananthan.notes.tasks.TasksRepository(db, api) }
    val taskSync by lazy { org.ananthan.notes.tasks.TaskSync(db, api) { session.markExpired() } }
    val sync by lazy { SyncEngine(db, files, api, repo) { session.markExpired() } }
    val attachments by lazy { org.ananthan.notes.files.FilesRepository(db, api, File(app.filesDir, "uploads")) }
    val remember by lazy { org.ananthan.notes.remember.RememberRepository(db, File(app.filesDir, "remember"), api) }
    /** Text or a picture shared into the app, waiting to become a task. */
    val shared = MutableStateFlow<org.ananthan.notes.ui.tasks.SharedCapture?>(null)
    val records by lazy { org.ananthan.notes.records.RecordsRepository(db) }
    val webIcons by lazy { org.ananthan.notes.records.WebIcons(File(app.cacheDir, "icons"), http) }
    val stocks by lazy { org.ananthan.notes.stocks.StocksRepository(File(app.filesDir, "stocks"), api) }
    val invoices by lazy { org.ananthan.notes.invoices.InvoicesRepository(File(app.filesDir, "invoices"), api, api) }
    val greetings by lazy { org.ananthan.notes.greetings.GreetingsRepository(File(app.filesDir, "greetings"), api) }
    /** Results of background syncs, for in-app messages (phone copies, problems). */
    val syncEvents = MutableSharedFlow<SyncReport>(extraBufferCapacity = 4)

    val appearancePrefs = AppearancePrefs(prefs)
    /** Light or dark, and how large notes read; loaded before the first screen shows. */
    val appearance = MutableStateFlow(Appearance())

    /** Changes on this phone that the website doesn't have yet; files are counted on their own. */
    fun waiting(): Flow<Int> = combine(repo.pendingCount(), tasks.pendingCount(), remember.pendingCount(), records.pendingCount()) { it.sum() }

    /** Forgets everything on this phone. Android closes the app while it does. */
    fun clearPhone() { (app.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).clearApplicationUserData() }

    /** True once the saved sign-in has been read (the splash screen stays up until then). */
    val ready = MutableStateFlow(false)
    private val connectivity by lazy { Connectivity(app) { requestSync() } }
    val online: StateFlow<Boolean> get() = connectivity.online

    /** Ask for a background sync. Never throws (WorkManager may be unavailable, e.g. in tests). */
    fun requestSync() {
        runCatching { SyncWorker.request(app) }
    }
}
