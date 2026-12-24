package org.ananthan.notes.ui.records

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import org.ananthan.notes.data.NotesDb
import org.ananthan.notes.records.FakeRecordRemote
import org.ananthan.notes.records.RecordKind
import org.ananthan.notes.records.RecordsRepository
import org.ananthan.notes.records.str
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
class RecordsViewModelTest {
    private val dispatcher = StandardTestDispatcher()
    private lateinit var db: NotesDb
    private lateinit var repo: RecordsRepository
    private val web = FakeRecordRemote()
    private var syncs = 0

    @Before fun setUp() {
        Dispatchers.setMain(dispatcher)
        db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), NotesDb::class.java)
            .allowMainThreadQueries().setQueryCoroutineContext(dispatcher).build()
        repo = RecordsRepository(db)
    }
    @After fun tearDown() { db.close(); Dispatchers.resetMain() }

    private fun vm() = RecordsViewModel(RecordKind.Contact, repo, web, { syncs++ }, sortKey = { it.str("name").orEmpty() },
        searchText = { listOfNotNull(it.str("name"), it.str("company")).joinToString(" ") })

    @Test fun listIsSortedAndSearchMatchesAnyWordInAnyOrder() = runTest(dispatcher) {
        web.web("name" to "Zoe Park", "company" to "Initech"); web.web("name" to "Adam Li", "company" to "Acme")
        val vm = vm(); vm.refresh(); advanceUntilIdle()
        assertEquals(listOf("Adam Li", "Zoe Park"), vm.state.value.shown.map { it.fields.str("name") })
        vm.search("initech zoe"); advanceUntilIdle()
        assertEquals(listOf("Zoe Park"), vm.state.value.shown.map { it.fields.str("name") })
        vm.search(""); advanceUntilIdle()
        assertEquals(2, vm.state.value.shown.size)
    }

    @Test fun addingShowsAtOnceAndAsksForASync() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        vm.create(buildJsonObject { put("name", "New Person"); put("company", "Acme") }); advanceUntilIdle()
        assertEquals("New Person", vm.state.value.shown.single().fields.str("name"))
        assertTrue(syncs > 0)
    }

    @Test fun deleteHidesItWithUndoAndUndoBringsItBack() = runTest(dispatcher) {
        web.web("name" to "Keep Me", "company" to "Acme")
        val vm = vm(); vm.refresh(); advanceUntilIdle()
        val rec = vm.state.value.shown.single()
        vm.delete(rec); advanceUntilIdle()
        assertTrue(vm.state.value.shown.isEmpty())
        assertEquals(rec.id, vm.state.value.undo?.id)
        vm.undo(); advanceUntilIdle()
        assertEquals(1, vm.state.value.shown.size)
        assertNull(vm.state.value.undo)
    }

    @Test fun offlineRefreshSaysSoAndKeepsTheList() = runTest(dispatcher) {
        web.web("name" to "Cached", "company" to "Acme")
        val vm = vm(); vm.refresh(); advanceUntilIdle()
        web.offline = true
        vm.refresh(); advanceUntilIdle()
        assertEquals(1, vm.state.value.shown.size)
        assertEquals("You're offline — showing what's on the phone.", vm.state.value.notice)
    }
}
