package org.ananthan.notes.ui.tasks

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import org.ananthan.notes.files.FileTarget
import org.ananthan.notes.files.FileTooBigException
import org.ananthan.notes.files.PendingUpload
import org.ananthan.notes.files.sizeLabel
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import org.ananthan.notes.files.FilesRepository
import java.io.IOException
import org.ananthan.notes.api.AuthExpiredException
import org.ananthan.notes.api.DraftTask
import org.ananthan.notes.auth.SessionState
import org.ananthan.notes.auth.SessionStore
import org.ananthan.notes.tasks.PageLink
import org.ananthan.notes.tasks.Lane
import org.ananthan.notes.tasks.LaneOption
import org.ananthan.notes.tasks.TasksRepository
import org.ananthan.notes.tasks.laneOptions
import org.ananthan.notes.tasks.laneTasks
import org.ananthan.notes.ui.common.Outcome
import org.ananthan.notes.ui.common.guarded
import java.time.LocalDate
import java.time.ZoneId

/** Tasks Gemini (or the phone) proposed from speech, waiting for you to keep, edit or drop. */
data class Review(
    val heard: String,
    val drafts: List<DraftTask>,
    val fromGemini: Boolean,
    val link: PageLink? = null,
    /** A screenshot the task was made from; kept on the task when [attachImage]. */
    val image: CapturedImage? = null,
    val attachImage: Boolean = false,
)

/** A picture to read with Gemini (already shrunk for sending). */
class CapturedImage(val bytes: ByteArray, val mime: String, val name: String)

data class TasksUi(
    val lanes: List<Lane> = emptyList(),
    /** Every heading the filter can show, with open counts. */
    val options: List<LaneOption> = emptyList(),
    /** Headings the filter shows; empty means all. */
    val shown: Set<String> = emptySet(),
    val collapsed: Set<String> = emptySet(),
    val openToday: Int = 0,
    val overdue: Int = 0,
    val session: SessionState = SessionState.NeverSignedIn,
    val pending: Int = 0,
    val offline: Boolean = false,
    val refreshing: Boolean = false,
    val loaded: Boolean = false,
    val thinking: Boolean = false,
    val review: Review? = null,
    /** A short message to show once (e.g. why a capture didn't work). */
    val notice: String? = null,
    /** "yyyy-MM-dd", for marking overdue tasks. */
    val todayKey: String = java.time.LocalDate.now().toString(),
)

private data class Extra(val refreshing: Boolean = false, val offline: Boolean = false, val loaded: Boolean = false, val thinking: Boolean = false, val review: Review? = null, val notice: String? = null)

class TasksViewModel(
    private val repo: TasksRepository,
    private val session: SessionStore,
    online: StateFlow<Boolean>,
    private val requestSync: () -> Unit,
    private val view: TaskViewPrefs,
    private val files: FilesRepository? = null,
    private val today: () -> LocalDate = { LocalDate.now() },
) : ViewModel() {
    private val extra = MutableStateFlow(Extra())
    private val layout = combine(repo.groups(), view.shown, view.collapsed) { g, s, c -> Triple(g, s, c) }

    val state: StateFlow<TasksUi> = combine(repo.tasks(), layout, session.state, repo.pendingCount(), extra) { tasks, (groups, shownRaw, collapsed), ss, pending, x ->
        val options = laneOptions(tasks, groups)
        // A chosen heading that no longer exists is ignored (and if none is left, everything shows)
        val shown = shownRaw.filter { k -> options.any { it.key == k } }.toSet()
        val lanes = laneTasks(tasks, groups, shown)
        val open = lanes.filter { it.kind != Lane.Kind.Done }.flatMap { it.tasks }
        val day = today().toString()
        TasksUi(
            todayKey = day, lanes = lanes, options = options, shown = shown, collapsed = collapsed,
            openToday = open.count { it.dueDay == day },
            overdue = open.count { it.dueDay != null && it.dueDay < day },
            session = ss, pending = pending, offline = x.offline, refreshing = x.refreshing, loaded = x.loaded,
            thinking = x.thinking, review = x.review, notice = x.notice,
        )
    }.stateIn(viewModelScope, SharingStarted.Eagerly, TasksUi())

    /** Show only these headings (empty: all). Remembered across restarts. */
    fun setShown(keys: Set<String>) { viewModelScope.launch { view.setShown(keys) } }

    fun toggleCollapsed(key: String) {
        val now = state.value.collapsed
        viewModelScope.launch { view.setCollapsed(if (key in now) now - key else now + key) }
    }

    /** Fold or open every heading on screen. */
    fun setAllCollapsed(collapse: Boolean) {
        val keys = state.value.lanes.map { it.key }.toSet()
        val now = state.value.collapsed
        viewModelScope.launch { view.setCollapsed(if (collapse) now + keys else now - keys) }
    }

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
    fun add(draft: DraftTask, link: PageLink? = null, picked: List<org.ananthan.notes.ui.files.PickedFile> = emptyList()) = after {
        val id = repo.addTask(draft, link)
        picked.forEach { p -> runCatching { files?.queue(FileTarget.Task, id, p.name, p.mime, p.open()) } }
    }

    /** The question to Gemini that is on its way */
    private var asking: Job? = null

    /** Speech recognised: ask Gemini for tasks, then show them for review. */
    fun heard(text: String, link: PageLink? = null) {
        if (text.isBlank()) return
        asking?.cancel()
        asking = viewModelScope.launch {
            extra.value = extra.value.copy(thinking = true)
            val result = repo.proposeFromSpeech(text, today().toString(), ZoneId.systemDefault().id)
            ensureActive()
            val drafts = result.getOrNull()
            if (result.exceptionOrNull() is AuthExpiredException) session.markExpired()
            extra.value = extra.value.copy(
                thinking = false,
                review = drafts?.takeIf { it.isNotEmpty() }?.let { Review(text, it, it.all { d -> d.fromGemini }, link) }
                    ?: Review(text, listOf(DraftTask(text.trim().replaceFirstChar { c -> c.uppercase() }, fromGemini = false)), false, link),
            )
        }
    }

    /**
     * Pasted text and/or a screenshot: Gemini (through the website) proposes one task to review.
     * Offline, text still becomes a plain task; a screenshot alone can't be read, so say why.
     * [fallbackTitle]: the task's title when Gemini can't be reached and there are no words (a parked photo).
     */
    fun capture(text: String, image: CapturedImage?, link: PageLink? = null, fallbackTitle: String? = null) {
        val f = files ?: return
        if (text.isBlank() && image == null) return
        asking?.cancel()
        asking = viewModelScope.launch {
            extra.value = extra.value.copy(thinking = true)
            val draft = try {
                f.capture(text, image?.bytes, image?.mime)
            } catch (_: AuthExpiredException) {
                session.markExpired(); null
            } catch (_: IOException) {
                null
            }
            ensureActive()
            val said = text.trim()
            extra.value = when {
                draft != null -> extra.value.copy(thinking = false, review = Review(said, listOf(draft), true, link, image, image != null))
                said.isNotEmpty() -> extra.value.copy(thinking = false,
                    review = Review(said, listOf(DraftTask(said.lineSequence().first().replaceFirstChar { it.uppercase() }.take(200),
                        notes = if (said.contains('\n')) said.take(4000) else "", fromGemini = false)), false, link, image, image != null))
                fallbackTitle != null -> extra.value.copy(thinking = false,
                    review = Review("", listOf(DraftTask(fallbackTitle, fromGemini = false)), false, link, image, image != null))
                else -> extra.value.copy(thinking = false, notice = "Couldn't read the screenshot. Check your connection and try again.")
            }
        }
    }

    /** Files waiting to upload (for any task), shown on their task until sent. */
    val uploads: StateFlow<List<PendingUpload>> = (files?.allPending()?.map { l -> l.filter { it.kind == FileTarget.Task.kind } } ?: flowOf(emptyList()))
        .stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())

    /** Add a file to a task: kept on the phone, then sent to Google Drive by sync. */
    fun attach(taskId: String, name: String, mime: String, open: () -> java.io.InputStream) {
        val f = files ?: return
        viewModelScope.launch {
            try {
                f.queue(FileTarget.Task, taskId, name, mime, open())
                requestSync()
            } catch (e: FileTooBigException) {
                extra.value = extra.value.copy(notice = "That file is too big (over ${sizeLabel(e.limit)}). Add it to Google Drive and paste its link in the notes.")
            } catch (_: Exception) {
                extra.value = extra.value.copy(notice = "Couldn't read that file.")
            }
        }
    }

    fun cancelUpload(id: String) { viewModelScope.launch { files?.cancel(id) } }
    fun retryUpload(id: String) { viewModelScope.launch { files?.retry(id); requestSync() } }

    fun removeFile(taskId: String, fileId: String) {
        val f = files ?: return
        viewModelScope.launch {
            try { f.removeTaskFile(taskId, fileId) } catch (_: AuthExpiredException) { session.markExpired() } catch (_: IOException) {
                extra.value = extra.value.copy(notice = "Couldn't remove the file. Check your connection and try again.")
            }
        }
    }

    fun setAttachImage(on: Boolean) {
        val r = extra.value.review ?: return
        extra.value = extra.value.copy(review = r.copy(attachImage = on && r.image != null))
    }

    fun noticeShown() { extra.value = extra.value.copy(notice = null) }

    fun updateDraft(index: Int, draft: DraftTask) {
        val r = extra.value.review ?: return
        extra.value = extra.value.copy(review = r.copy(drafts = r.drafts.toMutableList().also { if (index in it.indices) it[index] = draft }))
    }

    fun removeDraft(index: Int) {
        val r = extra.value.review ?: return
        val left = r.drafts.filterIndexed { i, _ -> i != index }
        extra.value = extra.value.copy(review = if (left.isEmpty()) null else r.copy(drafts = left))
    }

    /** Puts the proposed tasks away, or stops the answer that is still on its way. */
    fun dismissReview() { asking?.cancel(); extra.value = extra.value.copy(thinking = false, review = null) }

    /** Tasks that were put away are wanted after all. */
    fun review(r: Review) { extra.value = extra.value.copy(review = r) }

    fun saveDrafts() {
        val r = extra.value.review ?: return
        extra.value = extra.value.copy(review = null)
        after {
            r.drafts.filter { it.title.isNotBlank() }.forEach { d ->
                val id = repo.addTask(d, r.link)
                val img = r.image
                if (r.attachImage && img != null && r.drafts.size == 1) {
                    runCatching { files?.queue(FileTarget.Task, id, img.name, img.mime, img.bytes.inputStream()) }
                }
            }
        }
    }
}
