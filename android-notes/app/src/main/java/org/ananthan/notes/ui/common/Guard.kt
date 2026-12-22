package org.ananthan.notes.ui.common

import org.ananthan.notes.api.AuthExpiredException
import org.ananthan.notes.auth.SessionStore
import java.io.IOException

enum class Outcome { Ok, Offline, SignedOut, Failed }

/** Run a website call for a screen: offline and signed-out become states, never crashes. */
suspend fun guarded(session: SessionStore, block: suspend () -> Unit): Outcome = try {
    block()
    Outcome.Ok
} catch (_: AuthExpiredException) {
    session.markExpired()
    Outcome.SignedOut
} catch (_: org.ananthan.notes.api.ApiException) {
    Outcome.Failed
} catch (_: IOException) {
    Outcome.Offline
}
