package org.ananthan.notes.shots

import org.ananthan.notes.data.FakeGreetings
import org.ananthan.notes.greetings.GreetingHoliday
import org.ananthan.notes.greetings.GreetingsState
import org.ananthan.notes.ui.greetings.GreetingsActions
import org.ananthan.notes.ui.greetings.GreetingsScreen
import org.ananthan.notes.ui.greetings.GreetingsTab
import org.ananthan.notes.ui.greetings.GreetingsUi
import org.ananthan.notes.ui.greetings.HolidaySheet
import org.ananthan.notes.ui.greetings.PersonSheet
import org.junit.Test

/** Made-up people only. */
class GreetingsShots : ScreenShots() {
    private val s = FakeGreetings.SAMPLE
    private val ui = GreetingsUi(s)

    @Test fun people() = both("greetings-people") { GreetingsScreen(ui, GreetingsActions()) }
    @Test fun paused() = both("greetings-paused") { GreetingsScreen(ui.copy(state = s.copy(paused = true), error = "No connection. Try again when you’re online."), GreetingsActions()) }
    @Test fun holidays() = both("greetings-holidays") { GreetingsScreen(ui, GreetingsActions(), GreetingsTab.Holidays) }
    @Test fun sent() = both("greetings-sent") { GreetingsScreen(ui, GreetingsActions(), GreetingsTab.Sent) }
    @Test fun empty() = both("greetings-empty") { GreetingsScreen(GreetingsUi(GreetingsState(today = "2026-12-25")), GreetingsActions()) }
    @Test fun person() = both("greetings-person") { PersonSheet(s.people[0], s.people[0].copy(contact = "mee"), {}, s, { _, _ -> }, {}, {}) }
    @Test fun holiday() = both("greetings-holiday") { HolidaySheet(GreetingHoliday(), null, {}, { _, _, _ -> }, {}, {}) }
}
