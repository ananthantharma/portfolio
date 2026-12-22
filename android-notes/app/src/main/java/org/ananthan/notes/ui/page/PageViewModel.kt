package org.ananthan.notes.ui.page

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import org.ananthan.notes.api.ApiException
import org.ananthan.notes.api.AuthExpiredException
import org.ananthan.notes.auth.SessionStore
import org.ananthan.notes.data.NotesRepository
import org.ananthan.notes.data.PageWithTabs
import org.ananthan.notes.tasks.TaskEntity
import org.ananthan.notes.tasks.TasksRepository
import java.io.IOException

enum class PageStatus { Loading, Ready, NotOnPhone, Gone }

/** One tab as the page screen shows it. */
data class TabView(val key: String, val title: String, val color: String?, val html: String, val editable: Boolean, val flagged: Boolean)

data class PageUi(
    val status: PageStatus = PageStatus.Loading,
    val title: String = "",
    val tabs: List<TabView> = emptyList(),
    val starred: Boolean = false,
    val flagged: Boolean = false,
    val updatedAt: String? = null,
    val offline: Boolean = false,
    val refreshing: Boolean = false,
    val tasks: List<TaskEntity> = emptyList(),
    val signedOut: Boolean = false,
)

private data class Extra(val fetched: Boolean = false, val offline: Boolean = false, val refreshing: Boolean = false, val gone: Boolean = false, val signedOut: Boolean = false)

/** A page: the phone's copy at once, then the website's latest. */
class PageViewModel(
    val pageId: String,
    private val repo: NotesRepository,
    private val tasks: TasksRepository,
    private val session: SessionStore,
    online: StateFlow<Boolean>,
    private val requestSync: () -> Unit,
) : ViewModel() {
    private val extra = MutableStateFlow(Extra())

    val state: StateFlow<PageUi> = combine(repo.page(pageId), tasks.forPage(pageId), extra) { page, linked, x -> build(page, linked, x) }
        .stateIn(viewModelScope, SharingStarted.Eagerly, PageUi())

    init {
        refresh()
        viewModelScope.launch { online.collect { if (it && extra.value.offline) refresh() } }
    }

    private fun build(p: PageWithTabs?, linked: List<TaskEntity>, x: Extra): PageUi {
        val status = when {
            p != null && p.tabs.isNotEmpty() -> PageStatus.Ready
            x.gone -> PageStatus.Gone
            !x.fetched -> PageStatus.Loading
            else -> PageStatus.NotOnPhone
        }
        val tabs = p?.tabs.orEmpty().map { t -> TabView(t.key, t.title, t.color, repo.tabHtml(pageId, t.key).orEmpty(), t.editable, t.isFlagged) }
        return PageUi(status, p?.page?.title.orEmpty(), tabs, p?.page?.isStarred == true, p?.page?.isFlagged == true, p?.page?.updatedAt,
            x.offline, x.refreshing, linked.sortedWith(compareBy({ it.done }, { it.dueDay ?: "9999" })), x.signedOut)
    }

    fun refresh() {
        viewModelScope.launch {
            extra.value = extra.value.copy(refreshing = true)
            var gone = false; var offline = false; var signedOut = false
            try {
                repo.openPage(pageId)
                gone = !repo.hasPage(pageId)
            } catch (_: AuthExpiredException) {
                session.markExpired(); signedOut = true
            } catch (e: ApiException) {
                gone = e.code == 404
            } catch (_: IOException) {
                offline = true
            }
            if (repo.hasPage(pageId)) repo.markOpened(pageId)
            extra.value = Extra(fetched = true, offline = offline, refreshing = false, gone = gone, signedOut = signedOut)
        }
    }

    fun toggleStar() = setField("isStarred", !state.value.starred)
    fun toggleFlag() = setField("isFlagged", !state.value.flagged)

    fun setTaskDone(id: String, done: Boolean) {
        viewModelScope.launch { tasks.setDone(id, done); requestSync() }
    }

    private fun setField(field: String, value: Boolean) {
        viewModelScope.launch { repo.setField(pageId, field, value); requestSync() }
    }
}
