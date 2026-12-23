package org.ananthan.notes.tasks

import androidx.room.withTransaction
import kotlinx.coroutines.flow.Flow
import org.ananthan.notes.api.ApiException
import org.ananthan.notes.api.AuthExpiredException
import org.ananthan.notes.api.DraftTask
import org.ananthan.notes.api.PRIORITIES
import org.ananthan.notes.api.TaskDto
import org.ananthan.notes.api.TasksRemote
import org.ananthan.notes.data.NotesDb
import java.io.IOException
import java.time.Instant
import java.util.UUID

/** Tasks kept on the phone; every change shows at once and is sent to the website by [TaskSync]. */
class TasksRepository(
    private val db: NotesDb,
    private val remote: TasksRemote,
    private val now: () -> Long = System::currentTimeMillis,
) {
    private val dao get() = db.tasks()

    fun tasks(): Flow<List<TaskEntity>> = dao.all()
    fun forPage(pageId: String): Flow<List<TaskEntity>> = dao.forPage(pageId)
    fun task(id: String): Flow<TaskEntity?> = dao.observe(id)
    fun pendingCount(): Flow<Int> = dao.opCount()

    /** Load tasks from the website. Tasks with unsent changes keep the phone's version. */
    /** Your own groups, for headings and the filter. */
    fun groups(): Flow<List<MyGroup>> = dao.groups()

    suspend fun refresh() {
        val fresh = remote.tasks()
        val groups = remote.taskGroups()
        db.withTransaction {
            dao.clearGroups()
            dao.upsertGroups(groups.map { MyGroup(it._id, it.name) })
            val pending = dao.ops().map { it.taskId }.toSet()
            val old = dao.list().associateBy { it.id }
            dao.upsert(fresh.filter { it._id !in pending }.map { fromDto(it, old[it._id]) })
            val ids = fresh.map { it._id }.toSet()
            old.values.filter { it.id !in ids && it.id !in pending && !it.isLocalOnly }.forEach { dao.delete(it.id) }
        }
    }

    suspend fun setDone(id: String, done: Boolean) = change(id) { t, op ->
        t.copy(done = done, completedAt = if (done) Instant.ofEpochMilli(now()).toString() else null) to op.copy(done = done)
    }

    suspend fun toggleSubtask(id: String, key: String, done: Boolean) = change(id) { t, op ->
        val item = t.subtasks.firstOrNull { it.key == key } ?: return@change t to op
        val ticks = item.serverId?.let { op.ticks + (it to done) } ?: op.ticks
        t.copy(subtasks = t.subtasks.map { if (it.key == key) it.copy(done = done) else it }) to op.copy(ticks = ticks)
    }

    suspend fun addSubtask(id: String, title: String) {
        val clean = title.trim().ifEmpty { return }
        change(id) { t, op ->
            val item = Subtask(UUID.randomUUID().toString(), clean)
            t.copy(subtasks = t.subtasks + item) to op.copy(addedItems = op.addedItems + item.key)
        }
    }

    suspend fun edit(id: String, title: String, notes: String, priority: String, dueDay: String?) = change(id) { t, op ->
        val n = t.copy(title = title.trim().ifEmpty { t.title }, notes = notes, priority = priority.takeIf { it in PRIORITIES } ?: "None", dueDay = dueDay)
        val edited = buildSet {
            if (n.title != t.title) add("title"); if (n.notes != t.notes) add("notes")
            if (n.priority != t.priority) add("priority"); if (n.dueDay != t.dueDay) add("dueDate")
        }
        n to op.copy(edited = op.edited + edited)
    }

    /** Add a task (synced later). Returns its temporary id. */
    suspend fun addTask(draft: DraftTask, link: PageLink?): String {
        val id = "local-" + UUID.randomUUID()
        val t = TaskEntity(
            id = id, title = draft.title.trim().ifEmpty { "New task" }, priority = draft.priority.takeIf { it in PRIORITIES } ?: "None",
            dueDay = draft.dueDate?.takeIf { Regex("""\d{4}-\d{2}-\d{2}""").matches(it) }, notes = draft.notes.trim(),
            subtasks = draft.subtasks.map { it.trim() }.filter { it.isNotEmpty() }.map { Subtask(UUID.randomUUID().toString(), it) },
            sourcePageId = link?.pageId, sourcePageTitle = link?.pageTitle, tabId = link?.tabKey, tabName = link?.tabName,
            createdAt = Instant.ofEpochMilli(now()).toString(), isLocalOnly = true,
        )
        db.withTransaction {
            dao.upsert(listOf(t))
            dao.upsertOp(PendingTaskOp(id, create = true))
        }
        return id
    }

    /**
     * Ask Gemini (through the website) to turn what you said into tasks. Offline, or if Gemini
     * fails, what you said becomes one plain task to review instead.
     */
    suspend fun proposeFromSpeech(text: String, today: String, timeZone: String): Result<List<DraftTask>> {
        val said = text.trim()
        if (said.isEmpty()) return Result.success(emptyList())
        return try {
            Result.success(remote.voiceTasks(said, today, timeZone).ifEmpty { listOf(plain(said)) })
        } catch (e: AuthExpiredException) {
            Result.failure(e)
        } catch (_: IOException) {
            Result.success(listOf(plain(said)))
        } catch (_: ApiException) {
            Result.success(listOf(plain(said)))
        }
    }

    private fun plain(said: String) = DraftTask(said.replaceFirstChar { it.uppercase() }.take(200), fromGemini = false)

    private suspend fun change(id: String, block: (TaskEntity, PendingTaskOp) -> Pair<TaskEntity, PendingTaskOp>) {
        db.withTransaction {
            val t = dao.get(id) ?: return@withTransaction
            val op = dao.op(id) ?: PendingTaskOp(id)
            val (nt, nop) = block(t, op)
            dao.upsert(listOf(nt))
            dao.upsertOp(nop.copy(version = op.version + 1, failed = false, error = null))
        }
    }

    companion object {
        fun fromDto(d: TaskDto, old: TaskEntity?): TaskEntity {
            val keys = old?.subtasks.orEmpty().associate { (it.serverId ?: "") to it.key }
            return TaskEntity(
                id = d._id, title = d.title, priority = d.priority, dueDay = d.dueDay, notes = d.notes.orEmpty(), done = d.done,
                completedAt = d.completedAt,
                subtasks = d.subtasks.map { Subtask(keys[it._id] ?: it._id ?: UUID.randomUUID().toString(), it.title, it.isCompleted, it._id) },
                sourcePageId = d.linkedPageId, sourcePageTitle = d.linkedPageTitle ?: old?.sourcePageTitle,
                tabId = d.tabId, tabName = d.tabName, createdAt = d.createdAt, updatedAt = d.updatedAt,
                vendorId = d.vendorId, vendorName = d.vendorName ?: old?.vendorName, taskGroupId = d.taskGroupId, sortOrder = d.order,
                files = d.attachments.map(org.ananthan.notes.files.TaskFile::from),
            )
        }
    }
}
