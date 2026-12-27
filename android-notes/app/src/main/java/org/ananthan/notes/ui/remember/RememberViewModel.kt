package org.ananthan.notes.ui.remember

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import org.ananthan.notes.remember.ParkedItem
import org.ananthan.notes.remember.RememberRepository

data class RememberUi(
    val items: List<ParkedItem> = emptyList(),
    /** Just deleted: the Undo offer. */
    val undo: ParkedItem? = null,
    /** Being made into a task. */
    val sorting: ParkedItem? = null,
    val notice: String? = null,
)

private data class Extra(val undo: ParkedItem? = null, val sorting: ParkedItem? = null, val notice: String? = null)

class RememberViewModel(
    private val repo: RememberRepository,
    private val requestSync: () -> Unit = {},
) : ViewModel() {
    private val extra = MutableStateFlow(Extra())

    val state: StateFlow<RememberUi> = combine(repo.items(), extra) { items, x -> RememberUi(items, x.undo, x.sorting, x.notice) }
        .stateIn(viewModelScope, SharingStarted.Eagerly, RememberUi())

    init {
        viewModelScope.launch { repo.tidy() }
        requestSync()
    }

    fun addNote(text: String) { viewModelScope.launch { if (repo.addNote(text) != null) requestSync() } }

    fun addPicture(bytes: ByteArray, text: String = "") {
        viewModelScope.launch {
            if (repo.addPicture(bytes, text) == null) extra.value = extra.value.copy(notice = "Couldn't read that picture.") else requestSync()
        }
    }

    private var writing: kotlinx.coroutines.Job? = null
    fun setText(id: String, text: String) { writing = viewModelScope.launch { repo.setText(id, text); requestSync() } }

    fun delete(id: String) {
        viewModelScope.launch {
            repo.delete(id)?.let { extra.value = extra.value.copy(undo = it) }
            // The website hears about it once Undo is no longer possible
            kotlinx.coroutines.delay(RememberRepository.UNDO_WINDOW_MS + 500)
            requestSync()
        }
    }

    fun undo() {
        val item = extra.value.undo ?: return
        extra.value = extra.value.copy(undo = null)
        viewModelScope.launch { repo.restore(item) }
    }

    fun undoShown() { extra.value = extra.value.copy(undo = null) }
    fun noticeShown() { extra.value = extra.value.copy(notice = null) }

    fun startTask(id: String) {
        viewModelScope.launch {
            writing?.join() // the task is made from the words as you just left them
            repo.get(id)?.let { extra.value = extra.value.copy(sorting = it) }
        }
    }

    /** The task was saved (it has its own copy of the picture): the item leaves the list. */
    fun taskSaved() {
        val item = extra.value.sorting ?: return
        extra.value = extra.value.copy(sorting = null)
        viewModelScope.launch { repo.done(item.id); requestSync() }
    }

    fun taskCancelled() { extra.value = extra.value.copy(sorting = null) }

    fun refresh() = requestSync()

    /** The item's picture on the phone (a website picture is downloaded once). */
    suspend fun picture(item: ParkedItem): String? = repo.picture(item)

    suspend fun download(item: ParkedItem, file: org.ananthan.notes.api.RememberFileDto, into: java.io.File) = repo.download(item, file, into)
}
