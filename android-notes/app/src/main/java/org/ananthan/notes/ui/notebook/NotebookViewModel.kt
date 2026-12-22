package org.ananthan.notes.ui.notebook

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import org.ananthan.notes.auth.SessionStore
import org.ananthan.notes.data.NotebookEntity
import org.ananthan.notes.data.NotesRepository
import org.ananthan.notes.data.PageEntity
import org.ananthan.notes.data.SectionEntity
import org.ananthan.notes.ui.common.Outcome
import org.ananthan.notes.ui.common.guarded

data class NotebookUi(
    val notebook: NotebookEntity? = null,
    val sections: List<SectionEntity> = emptyList(),
    val pages: List<PageEntity> = emptyList(),
    val refreshing: Boolean = false,
    val offline: Boolean = false,
    val loaded: Boolean = false,
)

class NotebookViewModel(
    val notebookId: String,
    private val repo: NotesRepository,
    private val session: SessionStore,
    online: StateFlow<Boolean>,
) : ViewModel() {
    private val status = MutableStateFlow(Triple(false, false, false)) // refreshing, offline, loaded

    val state: StateFlow<NotebookUi> = combine(
        repo.notebooks().map { all -> all.firstOrNull { it.id == notebookId } },
        repo.sections(notebookId),
        repo.rootPages(notebookId),
        status,
    ) { nb, sections, pages, st -> NotebookUi(nb, sections, pages, st.first, st.second, st.third) }
        .stateIn(viewModelScope, SharingStarted.Eagerly, NotebookUi())

    init {
        refresh()
        viewModelScope.launch { online.collect { if (it && status.value.second) refresh() } }
    }

    fun refresh() {
        viewModelScope.launch {
            status.value = status.value.copy(first = true)
            val outcome = guarded(session) { repo.refreshNotebook(notebookId) }
            status.value = Triple(false, outcome == Outcome.Offline, true)
        }
    }
}
