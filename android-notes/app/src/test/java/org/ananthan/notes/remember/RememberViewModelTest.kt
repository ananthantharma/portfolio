package org.ananthan.notes.remember

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.ananthan.notes.ui.TestEnv
import org.ananthan.notes.ui.remember.RememberViewModel
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.nio.file.Files

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@org.robolectric.annotation.GraphicsMode(org.robolectric.annotation.GraphicsMode.Mode.NATIVE)
class RememberViewModelTest {
    private val dispatcher = StandardTestDispatcher()
    private lateinit var env: TestEnv
    private lateinit var repo: RememberRepository

    @Before fun setUp() {
        Dispatchers.setMain(dispatcher)
        env = TestEnv(dispatcher)
        repo = RememberRepository(env.db, Files.createTempDirectory("rm").toFile(), io = dispatcher)
    }
    @After fun tearDown() { env.db.close(); Dispatchers.resetMain() }

    @Test fun noteIsParkedAtOnce() = runTest(dispatcher) {
        val vm = RememberViewModel(repo); advanceUntilIdle()
        vm.addNote("Book the dentist"); advanceUntilIdle()
        assertEquals(listOf("Book the dentist"), vm.state.value.items.map { it.text })
    }

    @Test fun deleteOffersUndo() = runTest(dispatcher) {
        val vm = RememberViewModel(repo)
        vm.addNote("Old idea"); advanceUntilIdle()
        vm.delete(vm.state.value.items.single().id); advanceUntilIdle()
        assertEquals(0, vm.state.value.items.size)
        assertEquals("Old idea", vm.state.value.undo!!.text)
        vm.undo(); advanceUntilIdle()
        assertEquals(listOf("Old idea"), vm.state.value.items.map { it.text })
        assertNull(vm.state.value.undo)
    }

    @Test fun madeIntoATaskLeavesTheList() = runTest(dispatcher) {
        val vm = RememberViewModel(repo)
        vm.addNote("Renew passport"); advanceUntilIdle()
        val id = vm.state.value.items.single().id
        vm.startTask(id); advanceUntilIdle()
        assertEquals(id, vm.state.value.sorting?.id)
        vm.taskSaved(); advanceUntilIdle()
        assertEquals(0, repo.count().first())
        assertNull(vm.state.value.sorting)
    }

    @Test fun aTaskIsMadeFromTheWordsYouJustChanged() = runTest(dispatcher) {
        val vm = RememberViewModel(repo)
        vm.addNote("Plumber"); advanceUntilIdle()
        val id = vm.state.value.items.single().id
        vm.setText(id, "Call the plumber about the leak"); vm.startTask(id); advanceUntilIdle()
        assertEquals("Call the plumber about the leak", vm.state.value.sorting?.text)
    }

    @Test fun cancellingTheTaskKeepsTheItem() = runTest(dispatcher) {
        val vm = RememberViewModel(repo)
        vm.addNote("Maybe later"); advanceUntilIdle()
        vm.startTask(vm.state.value.items.single().id); vm.taskCancelled(); advanceUntilIdle()
        assertEquals(1, repo.count().first())
    }

    @Test fun somethingThatIsntAPictureSaysSo() = runTest(dispatcher) {
        val vm = RememberViewModel(repo)
        vm.addPicture("nope".toByteArray()); advanceUntilIdle()
        assertEquals("Couldn't read that picture.", vm.state.value.notice)
        assertEquals(0, repo.count().first())
    }
}
