package org.ananthan.notes.shots

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.ananthan.notes.data.FakeGreetings
import org.ananthan.notes.greetings.GreetingHoliday
import org.ananthan.notes.greetings.GreetingsState
import org.ananthan.notes.ui.greetings.GreetingsActions
import org.ananthan.notes.ui.greetings.GreetingsScreen
import org.ananthan.notes.ui.greetings.GreetingsTab
import org.ananthan.notes.ui.greetings.GreetingsUi
import org.ananthan.notes.ui.greetings.HolidayForm
import org.ananthan.notes.ui.greetings.PersonForm
import org.junit.Test

/** Made-up people only. */
class GreetingsShots : ScreenShots() {
    private val ui = GreetingsUi(FakeGreetings.SAMPLE)
    @Composable private fun Sheet(content: @Composable () -> Unit) =
        Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.surfaceContainerLow) { Box(Modifier.padding(top = 24.dp)) { content() } }

    @Test fun people() = shot("greetings-people") { GreetingsScreen(ui, GreetingsActions()) }
    @Test fun peopleDark() = shot("greetings-people-dark", dark = true) { GreetingsScreen(ui.copy(state = ui.state!!.copy(paused = true)), GreetingsActions()) }
    @Test fun holidays() = shot("greetings-holidays") { GreetingsScreen(ui, GreetingsActions(), GreetingsTab.Holidays) }
    @Test fun sent() = shot("greetings-sent") { GreetingsScreen(ui, GreetingsActions(), GreetingsTab.Sent) }
    @Test fun empty() = shot("greetings-empty") { GreetingsScreen(GreetingsUi(GreetingsState(today = "2026-12-25")), GreetingsActions()) }
    @Test fun person() = shot("greetings-person") { Sheet { PersonForm(FakeGreetings.SAMPLE.people[0].copy(contact = "mee"), FakeGreetings.SAMPLE, { _, _ -> }, {}) } }
    @Test fun holiday() = shot("greetings-holiday") { Sheet { HolidayForm(GreetingHoliday(), { _, _, _ -> }, {}) } }
}
