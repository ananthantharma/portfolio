package org.ananthan.notes.tasks

import androidx.room.withTransaction
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.ananthan.notes.api.ApiException
import org.ananthan.notes.api.AuthExpiredException
import org.ananthan.notes.api.NewTaskBody
import org.ananthan.notes.api.SubtaskDto
import org.ananthan.notes.api.TaskChanges
import org.ananthan.notes.api.TaskDto
import org.ananthan.notes.api.TasksRemote
import org.ananthan.notes.data.DEFAULT_TAB
import org.ananthan.notes.data.NotesDb
import java.io.IOException

data class TaskSyncReport(val pushed: Int = 0, val failed: Int = 0, val authExpired: Boolean = false, val offline: Boolean = false)

/**
 * Sends queued task changes. A change leaves the queue only once the website took it. Checklist
 * ticks are merged into the website's current checklist (items added there meanwhile are kept).
 */
class TaskSync(private val db: NotesDb, private val remote: TasksRemote, private val onAuthExpired: suspend () -> Unit) {
    private val running = Mutex()
    private val dao get() = db.tasks()

    suspend fun syncAll(): TaskSyncReport = running.withLock {
        var r = TaskSyncReport()
        try {
            val ops = dao.ops()
            if (ops.isEmpty()) return@withLock r
            val needServer = ops.any { !it.create && (it.ticks.isNotEmpty() || it.addedItems.isNotEmpty()) }
            val server = if (needServer) remote.tasks().associateBy { it._id } else emptyMap()
            for (op in ops) r = push(op, server, r)
        } catch (_: AuthExpiredException) {
            onAuthExpired(); r = r.copy(authExpired = true)
        } catch (_: IOException) {
            r = r.copy(offline = true)
        }
        r
    }

    private suspend fun push(op: PendingTaskOp, server: Map<String, TaskDto>, r: TaskSyncReport): TaskSyncReport {
        val t = dao.get(op.taskId) ?: run { dao.deleteOp(op.taskId); return r }
        return try {
            if (op.create) {
                val pageId = t.sourcePageId?.let { db.outbox().alias(it) ?: it }?.takeUnless { it.startsWith("local-") }
                val saved = remote.createTask(NewTaskBody(
                    title = t.title, priority = t.priority, dueDate = t.dueDay, notes = t.notes.ifEmpty { null },
                    subtasks = t.subtasks.map { SubtaskDto(title = it.title, isCompleted = it.done) },
                    sourcePageId = pageId, tabId = t.tabId?.takeIf { pageId != null && it != DEFAULT_TAB }, tabName = t.tabName.takeIf { pageId != null },
                    isCompleted = t.done.takeIf { it },
                ))
                db.withTransaction {
                    val now = dao.op(op.taskId)
                    dao.delete(t.id); dao.deleteOp(t.id)
                    db.files().retarget("task", t.id, saved._id) // files waiting for this task follow it
                    dao.upsert(listOf(TasksRepository.fromDto(saved, null).copy(sourcePageTitle = t.sourcePageTitle)))
                    if (now != null && now.version != op.version) dao.upsertOp(PendingTaskOp(saved._id, done = dao.get(saved._id)?.done)) // later tick
                }
            } else {
                val subtasks = if (op.ticks.isEmpty() && op.addedItems.isEmpty()) null else {
                    val base = server[t.id]?.subtasks ?: t.subtasks.filter { it.serverId != null }.map { SubtaskDto(it.serverId, it.title, it.done) }
                    base.map { s -> op.ticks[s._id]?.let { s.copy(isCompleted = it) } ?: s } +
                        t.subtasks.filter { it.key in op.addedItems }.map { SubtaskDto(title = it.title, isCompleted = it.done) }
                }
                val saved = remote.updateTask(t.id, TaskChanges(
                    title = t.title.takeIf { "title" in op.edited }, notes = t.notes.takeIf { "notes" in op.edited },
                    priority = t.priority.takeIf { "priority" in op.edited }, dueDate = if ("dueDate" in op.edited) t.dueDay ?: "" else null,
                    isCompleted = op.done, subtasks = subtasks,
                ))
                db.withTransaction {
                    val now = dao.op(t.id)
                    val local = dao.get(t.id)
                    // Give phone-added items their website ids (the website keeps list order)
                    val addedIds = if (subtasks != null) saved.subtasks.drop(subtasks.size - op.addedItems.size).mapNotNull { it._id } else emptyList()
                    val idFor = op.addedItems.zip(addedIds).toMap()
                    val fresh = TasksRepository.fromDto(saved, local?.copy(subtasks = local.subtasks.map { s -> idFor[s.key]?.let { s.copy(serverId = it) } ?: s }))
                    if (now == null || now.version == op.version) {
                        dao.deleteOp(t.id); dao.upsert(listOf(fresh))
                    } else {
                        // More changes were made during the sync: keep the phone's version and what is still unsent
                        dao.upsertOp(now.copy(addedItems = now.addedItems - op.addedItems.toSet()))
                        local?.let { l -> dao.upsert(listOf(l.copy(subtasks = l.subtasks.map { s -> idFor[s.key]?.let { s.copy(serverId = it) } ?: s }))) }
                    }
                }
            }
            r.copy(pushed = r.pushed + 1)
        } catch (e: ApiException) {
            if (e.code == 404 && !op.create) {
                db.withTransaction { dao.deleteOp(t.id); dao.delete(t.id) } // deleted on the website
                r
            } else {
                dao.upsertOp(op.copy(failed = true, error = e.message))
                r.copy(failed = r.failed + 1)
            }
        }
    }
}
