package org.ananthan.notes.ui.home

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import org.ananthan.notes.auth.SessionState
import org.ananthan.notes.auth.SessionStore
import org.ananthan.notes.data.NotebookEntity
import org.ananthan.notes.data.NotesRepository
import org.ananthan.notes.data.PageEntity
import org.ananthan.notes.ui.common.Outcome
import org.ananthan.notes.ui.common.guarded

data class HomeUi(
    val notebooks: List<NotebookEntity> = emptyList(),
    val recent: List<PageEntity> = emptyList(),
    val starred: List<PageEntity> = emptyList(),
    val flagged: List<PageEntity> = emptyList(),
    val session: SessionState = SessionState.NeverSignedIn,
    val account: String? = null,
    val pending: Int = 0,
    val offline: Boolean = false,
    val refreshing: Boolean = false,
    val loaded: Boolean = false,
)

private data class Status(val refreshing: Boolean = false, val offline: Boolean = false, val loaded: Boolean = false)

class HomeViewModel(
    private val repo: NotesRepository,
    private val session: SessionStore,
    online: StateFlow<Boolean>,
    private val requestSync: () -> Unit,
) : ViewModel() {
    private val status = MutableStateFlow(Status())

    private val lists = combine(repo.notebooks(), repo.recent(10), repo.starred(), repo.flagged()) { n, r, s, f -> listOf(n, r, s, f) }

    val state: StateFlow<HomeUi> = combine(lists, session.state, session.account, repo.pendingCount(), status) { l, ss, acct, pending, st ->
        @Suppress("UNCHECKED_CAST")
        HomeUi(l[0] as List<NotebookEntity>, l[1] as List<PageEntity>, l[2] as List<PageEntity>, l[3] as List<PageEntity>,
            ss, acct, pending, st.offline, st.refreshing, st.loaded)
    }.stateIn(viewModelScope, SharingStarted.Eagerly, HomeUi())

    init {
        refresh()
        requestSync()
        viewModelScope.launch { online.collect { if (it && status.value.offline) refresh() } }
    }

    fun refresh() {
        viewModelScope.launch {
            status.value = status.value.copy(refreshing = true)
            val outcome = guarded(session) { repo.refreshNotebooks() }
            status.value = Status(refreshing = false, offline = outcome == Outcome.Offline, loaded = true)
        }
    }
}
