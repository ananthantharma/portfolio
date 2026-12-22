package org.ananthan.notes

import android.app.Application

/** Application entry point; owns the app-wide [AppContainer] (manual dependency wiring). */
class NotesApp : Application() {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)
    }
}

/** Holds the app's long-lived objects. Later parts (API, store, sync) are added here. */
class AppContainer(val app: Application)
