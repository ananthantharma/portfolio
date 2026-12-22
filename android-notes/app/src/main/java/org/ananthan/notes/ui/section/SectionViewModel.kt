package org.ananthan.notes.ui.section

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import org.ananthan.notes.auth.SessionStore
import org.ananthan.notes.data.NotesRepository
import org.ananthan.notes.data.PageEntity
import org.ananthan.notes.data.SectionEntity
import org.ananthan.notes.ui.common.Outcome
import org.ananthan.notes.ui.common.guarded

data class SectionUi(
    val section: SectionEntity? = null,
    val pages: List<PageEntity> = emptyList(),
    val refreshing: Boolean = false,
    val offline: Boolean = false,
    val loaded: Boolean = false,
)

class SectionViewModel(
    val sectionId: String,
    private val repo: NotesRepository,
    private val session: SessionStore,
    online: StateFlow<Boolean>,
) : ViewModel() {
    private val status = MutableStateFlow(Triple(false, false, false))

    val state: StateFlow<SectionUi> = combine(repo.db.sections().observe(sectionId), repo.sectionPages(sectionId), status) { s, pages, st ->
        SectionUi(s, pages, st.first, st.second, st.third)
    }.stateIn(viewModelScope, SharingStarted.Eagerly, SectionUi())

    init {
        refresh()
        viewModelScope.launch { online.collect { if (it && status.value.second) refresh() } }
    }

    fun refresh() {
        viewModelScope.launch {
            status.value = status.value.copy(first = true)
            val outcome = guarded(session) { repo.refreshSection(sectionId) }
            status.value = Triple(false, outcome == Outcome.Offline, true)
        }
    }
}
