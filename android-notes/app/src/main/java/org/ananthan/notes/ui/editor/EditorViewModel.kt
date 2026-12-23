package org.ananthan.notes.ui.editor

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.ananthan.notes.data.NotesRepository

enum class SaveState { Saved, Unsaved, Saving }

data class EditorUi(
    val loading: Boolean = true,
    val pageTitle: String = "",
    val tabTitle: String = "",
    val html: String = "",
    /** False only when the tab isn't on the phone. */
    val editable: Boolean = false,
    /** Tables, pictures, colours or checklists: edited in place in the full editor so none of it is lost. */
    val rich: Boolean = false,
    val save: SaveState = SaveState.Saved,
)

/**
 * Edits one tab. Saves to the phone 1 s after typing stops and again when the screen is left
 * (on [saveScope], which outlives this screen), then asks sync to send it to the website.
 */
class EditorViewModel(
    private val pageId: String,
    private val key: String,
    private val repo: NotesRepository,
    private val requestSync: () -> Unit,
    private val saveScope: CoroutineScope,
) : ViewModel() {
    private val _state = MutableStateFlow(EditorUi())
    val state: StateFlow<EditorUi> = _state

    /** The editor's own HTML for the text as opened: typing is measured against this. */
    private var saved: String? = null
    private var latest: String? = null
    private var pending: Job? = null

    init {
        viewModelScope.launch {
            val p = repo.page(pageId).first()
            val tab = p?.tabs?.firstOrNull { it.key == key }
            _state.value = EditorUi(false, p?.page?.title.orEmpty(), tab?.title.orEmpty(),
                repo.tabHtml(pageId, key).orEmpty(), editable = tab != null, rich = tab != null && !tab.editable)
        }
    }

    /** Called once the editor has loaded the text, with the editor's HTML for it. */
    fun baseline(editorHtml: String) { if (saved == null) saved = editorHtml }

    fun changed(editorHtml: String) {
        if (!_state.value.editable || saved == null || editorHtml == (latest ?: saved)) return
        latest = editorHtml
        _state.update { it.copy(save = SaveState.Unsaved) }
        pending?.cancel()
        pending = viewModelScope.launch { delay(1000); save() }
    }

    private suspend fun save() {
        val html = latest ?: return
        if (html == saved) return
        _state.update { it.copy(save = SaveState.Saving) }
        repo.saveTabEdit(pageId, key, forSaving(html))
        saved = html
        requestSync()
        if (latest == html) _state.update { it.copy(save = SaveState.Saved) }
    }

    private fun forSaving(html: String) = if (_state.value.rich) org.ananthan.notes.html.RichEditHtml.forSaving(html) else html

    override fun onCleared() {
        pending?.cancel()
        val html = latest
        if (html != null && html != saved) saveScope.launch { repo.saveTabEdit(pageId, key, forSaving(html)); requestSync() }
    }
}
