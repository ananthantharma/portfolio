package org.ananthan.notes.ui

import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.ananthan.notes.auth.testPrefs
import org.ananthan.notes.ui.settings.Appearance
import org.ananthan.notes.ui.settings.AppearancePrefs
import org.ananthan.notes.ui.settings.Look
import org.ananthan.notes.ui.settings.NoteSize
import org.ananthan.notes.ui.settings.cameOfSync
import org.ananthan.notes.ui.settings.standsAt
import org.junit.Assert.assertEquals
import org.junit.Test

class SettingsTest {
    @Test fun theLookIsThePhonesUntilYouChooseOneAndThenStays() = runTest {
        val (prefs, _) = testPrefs()
        assertEquals(Appearance(Look.Phone, NoteSize.Normal), AppearancePrefs(prefs).flow.first())
        AppearancePrefs(prefs).setLook(Look.Dark)
        AppearancePrefs(prefs).setSize(NoteSize.Large)
        assertEquals(Appearance(Look.Dark, NoteSize.Large), AppearancePrefs(prefs).flow.first())
    }

    @Test fun aLookDecidesOverThePhone() {
        assertEquals(listOf(true, false), listOf(true, false).map { Look.Phone.dark(it) })
        assertEquals(listOf(false, false), listOf(true, false).map { Look.Light.dark(it) })
        assertEquals(listOf(true, true), listOf(true, false).map { Look.Dark.dark(it) })
    }

    @Test fun saysHowThingsStandWithTheWebsite() {
        assertEquals("Everything is on the website", standsAt(changes = 0, files = 0))
        assertEquals("1 change waiting", standsAt(1, 0))
        assertEquals("3 changes and 1 file waiting", standsAt(3, 1))
        assertEquals("2 files waiting", standsAt(0, 2))
    }

    @Test fun doesNotSayAllIsSyncedWhileSomethingWaits() {
        assertEquals("Synced just now.", cameOfSync(reached = true, waiting = 0))
        assertEquals("Not everything went through. It tries again by itself.", cameOfSync(reached = true, waiting = 2))
        assertEquals("Couldn't reach the website. It tries again by itself.", cameOfSync(reached = false, waiting = 2))
    }
}
