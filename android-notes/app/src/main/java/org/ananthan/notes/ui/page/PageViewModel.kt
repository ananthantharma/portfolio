package org.ananthan.notes.ui.page

import androidx.compose.foundation.layout.size
import androidx.datastore.preferences.core.edit
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import java.io.IOException
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import org.ananthan.notes.api.ApiException
import org.ananthan.notes.api.AuthExpiredException
import org.ananthan.notes.api.DraftTask
import org.ananthan.notes.api.PageFileDto
import org.ananthan.notes.auth.SessionStore
import org.ananthan.notes.data.NotesRepository
import org.ananthan.notes.data.PageWithTabs
import org.ananthan.notes.files.FileTarget
import org.ananthan.notes.files.FileTooBigException
import org.ananthan.notes.files.FilesRepository
import org.ananthan.notes.files.PendingUpload
import org.ananthan.notes.files.sizeLabel
import org.ananthan.notes.tasks.PageLink
import org.ananthan.notes.tasks.TaskEntity
import org.ananthan.notes.tasks.TasksRepository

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
    /** Files on the page (from the website) and those still waiting to upload. */
    val files: List<PageFileDto> = emptyList(),
    val uploads: List<PendingUpload> = emptyList(),
    val filesOffline: Boolean = false,
    val notice: String? = null,
    /** Set when this phone-made page reached the website under a new id: open that one instead. */
    val movedTo: String? = null,
)

private data class Extra(val fetched: Boolean = false, val offline: Boolean = false, val refreshing: Boolean = false, val gone: Boolean = false, val signedOut: Boolean = false, val movedTo: String? = null)
private data class FilesState(val list: List<PageFileDto> = emptyList(), val offline: Boolean = false, val notice: String? = null)

/** A page: the phone's copy at once, then the website's latest. */
class PageViewModel(
    val pageId: String,
    private val repo: NotesRepository,
    private val tasks: TasksRepository,
    private val session: SessionStore,
    online: StateFlow<Boolean>,
    private val requestSync: () -> Unit,
    private val files: FilesRepository? = null,
) : ViewModel() {
    private val extra = MutableStateFlow(Extra())
    private val fileState = MutableStateFlow(FilesState())
    private val uploads = files?.pending(FileTarget.Page, pageId) ?: flowOf(emptyList())

    val state: StateFlow<PageUi> = combine(repo.page(pageId), tasks.forPage(pageId), extra, fileState, uploads) { page, linked, x, f, up ->
        build(page, linked, x).copy(movedTo = x.movedTo, files = f.list, uploads = up, filesOffline = f.offline, notice = f.notice)
    }.stateIn(viewModelScope, SharingStarted.Eagerly, PageUi())

    init {
        refresh()
        // A page made on the phone gets its website id when it syncs: tell the screen where it went
        if (pageId.startsWith(NotesRepository.LOCAL_PREFIX)) viewModelScope.launch {
            repo.page(pageId).collect { p -> if (p == null) repo.resolveId(pageId)?.let { id -> extra.value = extra.value.copy(movedTo = id) } }
        }
        loadFiles()
        // When a file finishes uploading it leaves the queue: show the website's list again
        viewModelScope.launch {
            var before = 0
            uploads.collect { now -> if (now.size < before) loadFiles(); before = now.size }
        }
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
            extra.value = Extra(fetched = true, offline = offline, refreshing = false, gone = gone, signedOut = signedOut, movedTo = extra.value.movedTo)
        }
    }

    fun loadFiles() {
        val f = files ?: return
        viewModelScope.launch {
            fileState.value = try {
                fileState.value.copy(list = f.pageFiles(pageId), offline = false)
            } catch (_: AuthExpiredException) {
                session.markExpired(); fileState.value
            } catch (e: ApiException) {
                if (e.code == 404) fileState.value.copy(list = emptyList(), offline = false) else fileState.value.copy(offline = true)
            } catch (_: IOException) {
                fileState.value.copy(offline = true)
            }
        }
    }

    /** Add a file to the page: kept on the phone, then sent to Google Drive by sync. */
    fun attach(name: String, mime: String, open: () -> java.io.InputStream) {
        val f = files ?: return
        viewModelScope.launch {
            try {
                f.queue(FileTarget.Page, pageId, name, mime, open()); requestSync()
            } catch (e: FileTooBigException) {
                fileState.value = fileState.value.copy(notice = "That file is too big (over ${sizeLabel(e.limit)}).")
            } catch (_: Exception) {
                fileState.value = fileState.value.copy(notice = "Couldn't read that file.")
            }
        }
    }

    fun cancelUpload(id: String) { viewModelScope.launch { files?.cancel(id) } }
    fun retryUpload(id: String) { viewModelScope.launch { files?.retry(id); requestSync() } }

    fun removeFile(id: String) {
        val f = files ?: return
        viewModelScope.launch {
            try {
                f.removePageFile(id)
                fileState.value = fileState.value.copy(list = fileState.value.list.filter { it._id != id })
            } catch (_: AuthExpiredException) {
                session.markExpired()
            } catch (_: IOException) {
                fileState.value = fileState.value.copy(notice = "Couldn't remove the file. Check your connection and try again.")
            }
        }
    }

    fun noticeShown() { fileState.value = fileState.value.copy(notice = null) }

    fun toggleStar() = setField("isStarred", !state.value.starred)
    fun toggleFlag() = setField("isFlagged", !state.value.flagged)

    private fun task(block: suspend TasksRepository.() -> Unit) { viewModelScope.launch { tasks.block(); requestSync() } }

    fun setTaskDone(id: String, done: Boolean) = task { setDone(id, done) }
    fun editTask(id: String, title: String, notes: String, priority: String, dueDay: String?) = task { edit(id, title, notes, priority, dueDay) }
    fun tickTaskItem(id: String, key: String, done: Boolean) = task { toggleSubtask(id, key, done) }
    fun addTaskItem(id: String, title: String) = task { addSubtask(id, title) }

    /** A new task that belongs to this page (and to [tab], when the page has several). */
    fun addTask(draft: DraftTask, tab: TabView? = null) = task { addTask(draft, PageLink(pageId, state.value.title, tab?.key, tab?.title)) }

    private fun setField(field: String, value: Boolean) {
        viewModelScope.launch { repo.setField(pageId, field, value); requestSync() }
    }
}
