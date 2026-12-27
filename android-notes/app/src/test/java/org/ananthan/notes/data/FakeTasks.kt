package org.ananthan.notes.data

import org.ananthan.notes.api.ApiException
import org.ananthan.notes.api.AuthExpiredException
import org.ananthan.notes.api.DraftTask
import org.ananthan.notes.api.NewTaskBody
import org.ananthan.notes.api.SubtaskDto
import org.ananthan.notes.api.TaskChanges
import org.ananthan.notes.api.TaskDto
import org.ananthan.notes.api.TasksRemote
import kotlinx.serialization.json.JsonPrimitive
import java.io.IOException

/** In-memory website tasks for tests. */
class FakeTasks : TasksRemote {
    val tasks = linkedMapOf<String, TaskDto>()
    val groups = mutableListOf<org.ananthan.notes.api.TaskGroupDto>()
    val posts = mutableListOf<NewTaskBody>()
    val puts = mutableListOf<Pair<String, TaskChanges>>()
    var offline = false
    var signedOut = false
    var voiceReply: List<DraftTask> = emptyList()
    var voiceFails: Exception? = null
    /** How long an answer takes, in milliseconds */
    var voiceTakes = 0L
    val voiceCalls = mutableListOf<Triple<String, String, String>>()
    private var n = 1
    private var sub = 100

    private fun gate() {
        if (offline) throw IOException("offline")
        if (signedOut) throw AuthExpiredException()
    }

    private fun ids(list: List<SubtaskDto>) = list.map { if (it._id == null) it.copy(_id = "s${sub++}") else it }

    override suspend fun tasks(): List<TaskDto> { gate(); return tasks.values.toList() }
    override suspend fun taskGroups(): List<org.ananthan.notes.api.TaskGroupDto> { gate(); return groups.toList() }

    override suspend fun createTask(body: NewTaskBody): TaskDto {
        gate()
        posts += body
        val id = "W${n++}"
        val t = TaskDto(id, body.title, body.priority, body.dueDate?.let { "${it}T00:00:00.000Z" }, body.notes, body.isCompleted == true,
            subtasks = ids(body.subtasks), sourcePageId = body.sourcePageId?.let { JsonPrimitive(it) }, tabId = body.tabId, tabName = body.tabName,
            updatedAt = "u$n")
        tasks[id] = t
        return t
    }

    override suspend fun updateTask(id: String, changes: TaskChanges): TaskDto {
        gate()
        puts += id to changes
        val t = tasks[id] ?: throw ApiException(404, "To Do not found")
        val u = t.copy(
            title = changes.title ?: t.title,
            priority = changes.priority ?: t.priority,
            dueDate = changes.dueDate?.let { if (it.isEmpty()) null else "${it}T00:00:00.000Z" } ?: t.dueDate,
            notes = changes.notes ?: t.notes,
            isCompleted = changes.isCompleted ?: t.isCompleted,
            status = changes.isCompleted?.let { if (it) "done" else "todo" } ?: t.status,
            subtasks = changes.subtasks?.let(::ids) ?: t.subtasks,
            updatedAt = "u${n++}",
        )
        tasks[id] = u
        return u
    }

    override suspend fun voiceTasks(text: String, today: String, timeZone: String): List<DraftTask> {
        gate()
        voiceCalls += Triple(text, today, timeZone)
        kotlinx.coroutines.delay(voiceTakes)
        voiceFails?.let { throw it }
        return voiceReply
    }
}
