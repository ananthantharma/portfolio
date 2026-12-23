package org.ananthan.notes.ui.newpage

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.launch
import org.ananthan.notes.data.NotesRepository

/** Makes a new page on the phone, in the section or notebook it was opened from. Sync sends it later. */
class NewPageViewModel(
    private val repo: NotesRepository,
    private val sectionId: String?,
    private val notebookId: String?,
    private val requestSync: () -> Unit,
) : ViewModel() {
    /** [pickedNotebook]: for a quick note, the notebook chosen on the screen. */
    fun create(title: String, pickedNotebook: String? = null, made: (String) -> Unit) {
        viewModelScope.launch {
            val id = repo.createPage(title, sectionId, pickedNotebook ?: notebookId, "")
            requestSync()
            made(id)
        }
    }
}
