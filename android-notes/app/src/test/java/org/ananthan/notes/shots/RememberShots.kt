package org.ananthan.notes.shots

import org.ananthan.notes.api.DraftTask
import org.ananthan.notes.ui.common.Tab
import org.ananthan.notes.ui.remember.MakeTaskSheet
import org.ananthan.notes.ui.remember.RememberActions
import org.ananthan.notes.ui.remember.RememberScreen
import org.ananthan.notes.ui.remember.RememberUi
import org.ananthan.notes.ui.tasks.Review
import org.junit.Test

class RememberShots : ScreenShots() {
    private fun ui(n: Int = 5) = RememberUi(Sample.parked.take(n))
    @Test fun adding() = both("remember-add") { Tabbed(Tab.Remember) { RememberScreen(ui(3), RememberActions(), startText = "Ask the landlord about the parking spot") } }
    @Test fun empty() = both("remember-empty") { Tabbed(Tab.Remember) { RememberScreen(RememberUi(), RememberActions()) } }
    @Test fun open() = both("remember-open", { tap("Parking ticket", part = true) }) { Tabbed(Tab.Remember) { RememberScreen(ui(), RememberActions()) } }
    @Test fun makeTask() = both("remember-task") { Tabbed(Tab.Remember) { RememberScreen(ui(), RememberActions()) {
        MakeTaskSheet(false, Review("", listOf(DraftTask("Pay the parking ticket", "", "High", "2026-12-25")), true, image = Sample.picture(), attachImage = true), {}, { _, _ -> }, {}, {}, {}) } } }
}
