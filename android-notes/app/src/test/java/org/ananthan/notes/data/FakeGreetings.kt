package org.ananthan.notes.data

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.ananthan.notes.api.ApiException
import org.ananthan.notes.greetings.GreetingHoliday
import org.ananthan.notes.greetings.GreetingPerson
import org.ananthan.notes.greetings.GreetingsRemote
import org.ananthan.notes.greetings.GreetingsState
import org.ananthan.notes.greetings.SentGreeting
import java.io.IOException

/** Made-up people and holidays. Records the changes asked for; applies the two that tests look at. */
class FakeGreetings : GreetingsRemote {
    var offline = false
    var refusal: ApiException? = null
    val changes = mutableListOf<JsonObject>()
    var state = SAMPLE

    private fun gate() { if (offline) throw IOException("offline"); refusal?.let { throw it } }

    override suspend fun greetings(): GreetingsState { gate(); return state }

    override suspend fun changeGreetings(change: JsonObject): GreetingsState {
        gate(); changes += change
        val on = change["on"]?.jsonPrimitive?.content == "true"
        when (change["action"]!!.jsonPrimitive.content) {
            "setPaused" -> state = state.copy(paused = on)
            "setRemoved" -> state = state.copy(people = state.people.map { if (it.id == change["id"]!!.jsonPrimitive.content) it.copy(removed = on) else it })
        }
        return state
    }

    companion object {
        val SAMPLE = GreetingsState(
            today = "2026-12-25",
            people = listOf(
                GreetingPerson("p1", "Meera Example", "Meera", "Meera E", 12, 27, holidays = listOf("h1", "h2")),
                GreetingPerson("p2", "Arun Example", contact = "Arun Work", month = 3, day = 9, note = "Prefers a short message", holidays = listOf("h1")),
                GreetingPerson("p3", "Little Tara", contact = "Meera E", month = 12, day = 27, isChild = true),
                GreetingPerson("p4", "Sam Sample", month = 1, day = 2),
                GreetingPerson("p5", "Old Friend", contact = "Friend", month = 12, day = 26, removed = true),
            ),
            holidays = listOf(
                GreetingHoliday("h1", "New Year", "2026-01-01", true, "Happy New Year! Wishing you a great one"),
                GreetingHoliday("h2", "Diwali", "2026-11-08", false, "Happy Diwali to you and the family"),
            ),
            sent = listOf(
                SentGreeting("s1", "2026-12-24", "Arun Work", "Birthday", "Happy birthday Arun, have a great day!", "sent"),
                SentGreeting("s2", "2026-12-20", "Meera E", "Birthday", "Many happy returns!", "failed", "Phone was locked"),
            ),
            contacts = listOf("Meera E", "Arun Work", "Friend"),
        )
    }
}
