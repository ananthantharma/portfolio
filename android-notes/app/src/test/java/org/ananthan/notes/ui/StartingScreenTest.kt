package org.ananthan.notes.ui

import android.app.Application
import android.app.UiModeManager
import androidx.test.core.app.ApplicationProvider
import org.ananthan.notes.ui.settings.Look
import org.ananthan.notes.ui.settings.tellAndroid
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf

@RunWith(RobolectricTestRunner::class)
class StartingScreenTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()

    /** Android draws the starting screen by itself; without this it flashes white in front of a dark app. */
    @Test fun androidIsToldWhichLookYouChose() {
        val told = shadowOf(app.getSystemService(UiModeManager::class.java))
        for ((look, mode) in listOf(Look.Dark to UiModeManager.MODE_NIGHT_YES, Look.Light to UiModeManager.MODE_NIGHT_NO, Look.Phone to UiModeManager.MODE_NIGHT_AUTO)) {
            look.tellAndroid(app)
            assertEquals(look.name, mode, told.applicationNightMode)
        }
    }
}
