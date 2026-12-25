package org.ananthan.notes.greetings

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.ananthan.notes.api.ApiException
import org.ananthan.notes.data.FakeGreetings
import org.ananthan.notes.ui.greetings.GreetingsViewModel
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.nio.file.Files

@OptIn(ExperimentalCoroutinesApi::class)
class GreetingsViewModelTest {
    private val dispatcher = StandardTestDispatcher()
    private val remote = FakeGreetings()
    private val dir = Files.createTempDirectory("greetings").toFile()
    private val repo = GreetingsRepository(dir, remote, dispatcher)

    @Before fun setUp() = Dispatchers.setMain(dispatcher)
    @After fun tearDown() = Dispatchers.resetMain()

    @Test fun offlineItShowsTheLastListAndSaysWhy() = runTest(dispatcher) {
        GreetingsViewModel(repo); advanceUntilIdle()
        remote.offline = true
        val vm = GreetingsViewModel(repo)
        assertEquals(5, vm.state.value.state!!.people.size) // at once, from the phone
        advanceUntilIdle()
        assertNotNull(vm.state.value.state)
        assertEquals("No connection. Try again when you’re online.", vm.state.value.error)
    }

    @Test fun anotherAccountSeesNothingAndThePhonesCopyGoes() = runTest(dispatcher) {
        GreetingsViewModel(repo); advanceUntilIdle()
        remote.refusal = ApiException(403, "You do not have access to this page.")
        val vm = GreetingsViewModel(repo); advanceUntilIdle()
        assertNull(vm.state.value.state); assertNull(repo.cached())
        assertEquals("You do not have access to this page.", vm.state.value.error)
    }

    @Test fun pausingAndRemovingShowTheWebsitesAnswer() = runTest(dispatcher) {
        val vm = GreetingsViewModel(repo); advanceUntilIdle()
        vm.setPaused(true); vm.setRemoved(remote.state.people[1], true); advanceUntilIdle()
        val ui = vm.state.value
        assertTrue(ui.state!!.paused); assertTrue(ui.state!!.people[1].removed)
        assertEquals("Removed Arun Example. Find them under Removed.", ui.message)
    }

    @Test fun aFailedChangeKeepsTheListAndReportsToTheForm() = runTest(dispatcher) {
        val vm = GreetingsViewModel(repo); advanceUntilIdle()
        remote.refusal = ApiException(400, "That birthday is not a real date.")
        var problem: String? = "not called"
        vm.savePerson(GreetingPerson(name = "New", month = 2, day = 31)) { problem = it }; advanceUntilIdle()
        assertEquals("That birthday is not a real date.", problem)
        assertEquals(5, vm.state.value.state!!.people.size); assertNull(vm.state.value.message)
        vm.setPaused(true); advanceUntilIdle()
        assertEquals("That birthday is not a real date.", vm.state.value.message)
        assertEquals(false, vm.state.value.state!!.paused)
    }

    @Test fun onlyAJsonFileIsImported() = runTest(dispatcher) {
        val vm = GreetingsViewModel(repo); advanceUntilIdle()
        vm.import("not a list"); advanceUntilIdle()
        assertTrue(remote.changes.isEmpty()); assertEquals("That file could not be read.", vm.state.value.message)
        vm.import("""{"people":[{"name":"A"}]}"""); advanceUntilIdle()
        assertEquals("import", remote.changes.single()["action"]!!.jsonPrimitive.content)
        assertNotNull(remote.changes.single()["data"]!!.jsonObject["people"])
    }
}
