package org.ananthan.notes.ui.records

import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import org.ananthan.notes.api.ApiException
import org.ananthan.notes.ui.common.Sheet
import org.ananthan.notes.ui.tasks.CapturedImage
import org.ananthan.notes.ui.tasks.PasteStep
import org.ananthan.notes.ui.tasks.Pasted
import org.ananthan.notes.ui.tasks.Reading

/** Why reading a contact failed, in words for the sheet. */
fun contactReadError(e: Throwable): String = when {
    e is ApiException && e.code == 403 -> "Gemini isn't turned on for your account on the website."
    e is ApiException && e.code == 422 -> e.message ?: "Couldn’t find contact details in that."
    e is ApiException -> "Gemini couldn't read that just now. Try again."
    else -> "You're offline — Gemini needs the internet."
}

/**
 * Paste an email signature, a profile or a message, and/or add a screenshot (or a business card photo):
 * Gemini reads the contact, then the new-contact form opens filled in, to check and save.
 * [onRead] sends them to the website's Gemini; it throws when nothing was found.
 */
@Composable
fun ContactCaptureSheet(pasted: Pasted, onRead: suspend (String?, CapturedImage?) -> JsonObject, onFound: (JsonObject) -> Unit, onDismiss: () -> Unit) =
    Sheet(onDismiss) { ContactCaptureBody(pasted, onRead, onFound) }

@Composable
internal fun ColumnScope.ContactCaptureBody(pasted: Pasted, onRead: suspend (String?, CapturedImage?) -> JsonObject, onFound: (JsonObject) -> Unit) {
    val scope = rememberCoroutineScope()
    var reading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    if (reading) Reading("Reading it…", "Gemini is picking out the name, the company and how to reach them.")
    else PasteStep("Add with Gemini", "Paste a signature, a profile or a message, or add a screenshot or a photo of a card. You check the details before anything is saved.",
        "Priya Shah\nDirector, Strategic Sourcing\nAcme Corp · +1 416 555 0101", pasted, "Read with Gemini", error) {
        reading = true; error = null
        scope.launch {
            runCatching { onRead(pasted.text.takeIf { it.isNotBlank() }, pasted.image) }.onSuccess { onFound(it) }.onFailure { error = contactReadError(it) }
            reading = false
        }
    }
}
