package org.ananthan.notes.ui

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import org.ananthan.notes.auth.FakeCipher
import org.ananthan.notes.auth.SessionStore
import org.ananthan.notes.auth.testPrefs
import org.ananthan.notes.data.FakeRemote
import org.ananthan.notes.data.NotesDb
import org.ananthan.notes.data.NotesRepository
import org.ananthan.notes.data.TabFiles
import java.nio.file.Files

/** Real repository over an in-memory database and a fake website, for screen-logic tests. */
class TestEnv(dispatcher: CoroutineDispatcher) {
    val db: NotesDb = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext<Context>(), NotesDb::class.java)
        .allowMainThreadQueries().setQueryCoroutineContext(dispatcher).build()
    val remote = FakeRemote()
    val files = TabFiles(Files.createTempDirectory("tabs").toFile())
    val repo = NotesRepository(db, files, remote)
    /** Settings store on the test scheduler, so advanceUntilIdle also waits for its writes. */
    val prefs = testPrefs(scope = CoroutineScope(dispatcher + SupervisorJob())).first
    val session = SessionStore(prefs, FakeCipher())
    val online = MutableStateFlow(true)
    var syncRequests = 0
    val requestSync: () -> Unit = { syncRequests++ }
}
