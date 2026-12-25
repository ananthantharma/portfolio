package org.ananthan.notes.ui.greetings

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import org.ananthan.notes.api.ApiException
import org.ananthan.notes.api.AuthExpiredException
import org.ananthan.notes.greetings.GreetingChange
import org.ananthan.notes.greetings.GreetingHoliday
import org.ananthan.notes.greetings.GreetingPerson
import org.ananthan.notes.greetings.GreetingsRepository
import org.ananthan.notes.greetings.GreetingsState
import java.io.IOException

data class GreetingsUi(
    val state: GreetingsState? = null,
    val refreshing: Boolean = false,
    /** Why the list could not be loaded. */
    val error: String? = null,
    val message: String? = null,
)

/** Who gets birthday and holiday messages. Nothing is sent from here: a daily task does that. */
class GreetingsViewModel(private val repo: GreetingsRepository) : ViewModel() {
    private val _state = MutableStateFlow(GreetingsUi(repo.cached()))
    val state: StateFlow<GreetingsUi> = _state

    init { refresh() }

    fun refresh() {
        _state.update { it.copy(refreshing = true, error = null) }
        viewModelScope.launch {
            try {
                val s = repo.load()
                _state.update { it.copy(state = s, refreshing = false) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                val refused = e is ApiException && e.code == 403
                if (refused) repo.forget()
                _state.update { it.copy(state = if (refused) null else it.state, refreshing = false, error = reason(e)) }
            }
        }
    }

    /** [done] gets what went wrong, or null once it is saved. */
    fun savePerson(p: GreetingPerson, done: (String?) -> Unit) = change(GreetingChange.savePerson(p), "Saved ${p.shownName.trim()}.", done)
    fun saveHoliday(h: GreetingHoliday, everyone: Boolean, done: (String?) -> Unit) = change(GreetingChange.saveHoliday(h, everyone), "Saved ${h.name.trim()}.", done)

    fun setRemoved(p: GreetingPerson, on: Boolean) =
        change(GreetingChange.setRemoved(p.id, on), if (on) "Removed ${p.shownName}. Find them under Removed." else "${p.shownName} is back on the list.")
    fun tick(p: GreetingPerson, h: GreetingHoliday, on: Boolean) = change(GreetingChange.tick(p.id, h.id, on), null)
    fun tickAll(h: GreetingHoliday, on: Boolean) = change(GreetingChange.tickAll(h.id, on), if (on) "Ticked ${h.name} for everyone." else "Cleared ${h.name}.")
    fun deleteHoliday(h: GreetingHoliday) = change(GreetingChange.deleteHoliday(h.id), "Deleted ${h.name}.")
    fun setPaused(on: Boolean) = change(GreetingChange.setPaused(on), if (on) "Messages are paused." else "Messages will go out.")

    /** The greetings import file (JSON), for an empty list. */
    fun import(text: String) {
        val data = runCatching { Json.parseToJsonElement(text) }.getOrNull() as? JsonObject
        if (data == null) _state.update { it.copy(message = "That file could not be read.") }
        else change(GreetingChange.import(data), "Imported your list.")
    }

    fun messageShown() = _state.update { it.copy(message = null) }

    private fun change(body: JsonObject, saved: String?, done: ((String?) -> Unit)? = null) {
        viewModelScope.launch {
            try {
                val s = repo.change(body)
                _state.update { it.copy(state = s, error = null, message = saved ?: it.message) }
                done?.invoke(null)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                val why = reason(e)
                if (done != null) done(why) else _state.update { it.copy(message = why) }
            }
        }
    }

    private fun reason(e: Exception): String = when (e) {
        is AuthExpiredException -> "Sign in again to see your greetings."
        is ApiException -> e.message ?: "The website said no."
        is IOException -> "No connection. Try again when you’re online."
        else -> "Something went wrong. Please try again."
    }
}
