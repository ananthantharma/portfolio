package org.ananthan.notes.ui.tasks

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import org.ananthan.notes.api.AuthExpiredException
import org.ananthan.notes.api.DraftTask
import org.ananthan.notes.auth.SessionState
import org.ananthan.notes.auth.SessionStore
import org.ananthan.notes.tasks.PageLink
import org.ananthan.notes.tasks.TaskEntity
import org.ananthan.notes.tasks.TaskGroup
import org.ananthan.notes.tasks.TasksRepository
import org.ananthan.notes.tasks.groupTasks
import org.ananthan.notes.ui.common.Outcome
import org.ananthan.notes.ui.common.guarded
import java.time.LocalDate
import java.time.ZoneId

/** Tasks Gemini (or the phone) proposed from speech, waiting for you to keep, edit or drop. */
data class Review(val heard: String, val drafts: List<DraftTask>, val fromGemini: Boolean, val link: PageLink? = null)

data class TasksUi(
    val groups: List<Pair<TaskGroup, List<TaskEntity>>> = emptyList(),
    val openToday: Int = 0,
    val overdue: Int = 0,
    val session: SessionState = SessionState.NeverSignedIn,
    val pending: Int = 0,
    val offline: Boolean = false,
    val refreshing: Boolean = false,
    val loaded: Boolean = false,
    val thinking: Boolean = false,
    val review: Review? = null,
)

private data class Extra(val refreshing: Boolean = false, val offline: Boolean = false, val loaded: Boolean = false, val thinking: Boolean = false, val review: Review? = null)

class TasksViewModel(
    private val repo: TasksRepository,
    private val session: SessionStore,
    online: StateFlow<Boolean>,
    private val requestSync: () -> Unit,
    private val today: () -> LocalDate = { LocalDate.now() },
) : ViewModel() {
    private val extra = MutableStateFlow(Extra())

    val state: StateFlow<TasksUi> = combine(repo.tasks(), session.state, repo.pendingCount(), extra) { tasks, ss, pending, x ->
        val groups = groupTasks(tasks, today())
        TasksUi(
            groups = groups,
            openToday = groups.firstOrNull { it.first == TaskGroup.Today }?.second?.size ?: 0,
            overdue = groups.firstOrNull { it.first == TaskGroup.Overdue }?.second?.size ?: 0,
            session = ss, pending = pending, offline = x.offline, refreshing = x.refreshing, loaded = x.loaded,
            thinking = x.thinking, review = x.review,
        )
    }.stateIn(viewModelScope, SharingStarted.Eagerly, TasksUi())

    init {
        refresh()
        viewModelScope.launch { online.collect { if (it && extra.value.offline) refresh() } }
    }

    fun refresh() {
        viewModelScope.launch {
            extra.value = extra.value.copy(refreshing = true)
            val outcome = guarded(session) { repo.refresh() }
            extra.value = extra.value.copy(refreshing = false, offline = outcome == Outcome.Offline, loaded = true)
        }
    }

    private fun after(block: suspend () -> Unit) {
        viewModelScope.launch { block(); requestSync() }
    }

    fun setDone(id: String, done: Boolean) = after { repo.setDone(id, done) }
    fun toggleSubtask(id: String, key: String, done: Boolean) = after { repo.toggleSubtask(id, key, done) }
    fun addSubtask(id: String, title: String) = after { repo.addSubtask(id, title) }
    fun edit(id: String, title: String, notes: String, priority: String, dueDay: String?) = after { repo.edit(id, title, notes, priority, dueDay) }
    fun add(draft: DraftTask, link: PageLink? = null) = after { repo.addTask(draft, link) }

    /** Speech recognised: ask Gemini for tasks, then show them for review. */
    fun heard(text: String, link: PageLink? = null) {
        if (text.isBlank()) return
        viewModelScope.launch {
            extra.value = extra.value.copy(thinking = true)
            val result = repo.proposeFromSpeech(text, today().toString(), ZoneId.systemDefault().id)
            val drafts = result.getOrNull()
            if (result.exceptionOrNull() is AuthExpiredException) session.markExpired()
            extra.value = extra.value.copy(
                thinking = false,
                review = drafts?.takeIf { it.isNotEmpty() }?.let { Review(text, it, it.all { d -> d.fromGemini }, link) }
                    ?: Review(text, listOf(DraftTask(text.trim().replaceFirstChar { c -> c.uppercase() }, fromGemini = false)), false, link),
            )
        }
    }

    fun updateDraft(index: Int, draft: DraftTask) {
        val r = extra.value.review ?: return
        extra.value = extra.value.copy(review = r.copy(drafts = r.drafts.toMutableList().also { if (index in it.indices) it[index] = draft }))
    }

    fun removeDraft(index: Int) {
        val r = extra.value.review ?: return
        val left = r.drafts.filterIndexed { i, _ -> i != index }
        extra.value = extra.value.copy(review = if (left.isEmpty()) null else r.copy(drafts = left))
    }

    fun dismissReview() { extra.value = extra.value.copy(review = null) }

    fun saveDrafts() {
        val r = extra.value.review ?: return
        extra.value = extra.value.copy(review = null)
        after { r.drafts.filter { it.title.isNotBlank() }.forEach { repo.addTask(it, r.link) } }
    }
}
