package org.ananthan.notes.ui.records

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import org.ananthan.notes.records.Rec
import org.ananthan.notes.records.RecordKind
import org.ananthan.notes.records.RecordRemote
import org.ananthan.notes.records.RecordsRepository

data class RecordsUi(
    val all: List<Rec> = emptyList(),
    val shown: List<Rec> = emptyList(),
    val query: String = "",
    val refreshing: Boolean = false,
    /** Just deleted, offered back for a few seconds. */
    val undo: Rec? = null,
    val notice: String? = null,
)

/** One website list on the phone (contacts or bookmarks): search, add, edit, delete with undo, pull to refresh. */
class RecordsViewModel(
    private val kind: RecordKind,
    private val repo: RecordsRepository,
    private val remote: RecordRemote?,
    private val requestSync: () -> Unit,
    private val sortKey: (JsonObject) -> String,
    private val searchText: (JsonObject) -> String,
) : ViewModel() {
    private val query = MutableStateFlow("")
    private val extra = MutableStateFlow(RecordsUi())

    val state: StateFlow<RecordsUi> = combine(repo.observe(kind), query, extra) { list, q, x ->
        val sorted = list.sortedBy { sortKey(it.fields).lowercase() }
        val words = q.trim().lowercase().split(Regex("\\s+")).filter { it.isNotEmpty() }
        val shown = if (words.isEmpty()) sorted else sorted.filter { r -> searchText(r.fields).lowercase().let { t -> words.all { it in t } } }
        x.copy(all = sorted, shown = shown, query = q)
    }.stateIn(viewModelScope, SharingStarted.Eagerly, RecordsUi())

    fun search(q: String) { query.value = q }

    fun create(fields: JsonObject) = viewModelScope.launch { repo.create(kind, fields); requestSync() }
    fun update(id: String, changes: JsonObject) = viewModelScope.launch { repo.update(id, changes); requestSync() }

    fun delete(rec: Rec) = viewModelScope.launch {
        repo.delete(rec.id)
        extra.value = extra.value.copy(undo = rec)
        delay(RecordsRepository.UNDO_WINDOW_MS + 500)
        requestSync()
    }

    fun undo() = viewModelScope.launch {
        extra.value.undo?.let { repo.restore(it.id) }
        extra.value = extra.value.copy(undo = null)
    }
    fun undoShown() { extra.value = extra.value.copy(undo = null) }

    fun refresh() = viewModelScope.launch {
        val r = remote ?: return@launch
        extra.value = extra.value.copy(refreshing = true)
        val result = repo.sync(kind, r)
        extra.value = extra.value.copy(refreshing = false, notice = if (result.offline) "You're offline — showing what's on the phone." else extra.value.notice)
    }

    fun noticeShown() { extra.value = extra.value.copy(notice = null) }
}
