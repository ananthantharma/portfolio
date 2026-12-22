package org.ananthan.notes.ui.search

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.launch
import org.ananthan.notes.data.NotesRepository
import org.ananthan.notes.data.PageEntity
import java.io.IOException

data class SearchUi(
    val query: String = "",
    val results: List<PageEntity> = emptyList(),
    val searching: Boolean = false,
    /** Results come from notes stored on the phone (offline). */
    val offlineResults: Boolean = false,
    val searched: Boolean = false,
)

@OptIn(FlowPreview::class)
class SearchViewModel(private val repo: NotesRepository, private val online: StateFlow<Boolean>) : ViewModel() {
    private val query = MutableStateFlow("")
    private val _state = MutableStateFlow(SearchUi())
    val state: StateFlow<SearchUi> = _state

    init {
        viewModelScope.launch {
            query.debounce(300).distinctUntilChanged().collect { q -> run(q) }
        }
    }

    fun onQuery(q: String) {
        _state.value = _state.value.copy(query = q)
        query.value = q
    }

    private suspend fun run(q: String) {
        if (q.isBlank()) {
            _state.value = _state.value.copy(results = emptyList(), searching = false, searched = false)
            return
        }
        _state.value = _state.value.copy(searching = true)
        val (results, offline) = if (online.value) {
            try {
                repo.search(q, online = true) to false
            } catch (_: IOException) {
                repo.search(q, online = false) to true
            }
        } else repo.search(q, online = false) to true
        if (_state.value.query == q) _state.value = _state.value.copy(results = results, searching = false, offlineResults = offline, searched = true)
    }
}
