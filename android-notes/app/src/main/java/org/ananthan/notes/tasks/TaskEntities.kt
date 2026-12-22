package org.ananthan.notes.tasks

import androidx.room.ColumnInfo
import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow
import kotlinx.serialization.Serializable

/** A checklist item. [key] is stable on the phone; [serverId] is the website's id once it has one. */
@Serializable
data class Subtask(val key: String, val title: String, val done: Boolean = false, val serverId: String? = null)

@Entity(tableName = "tasks", primaryKeys = ["id"], indices = [Index("sourcePageId")])
data class TaskEntity(
    val id: String,
    val title: String,
    val priority: String = "None",
    /** "yyyy-MM-dd" or null. */
    val dueDay: String? = null,
    val notes: String = "",
    val done: Boolean = false,
    val completedAt: String? = null,
    val subtasks: List<Subtask> = emptyList(),
    val sourcePageId: String? = null,
    val sourcePageTitle: String? = null,
    val tabId: String? = null,
    val tabName: String? = null,
    val createdAt: String? = null,
    val updatedAt: String? = null,
    val isLocalOnly: Boolean = false,
    val vendorId: String? = null,
    val vendorName: String? = null,
    val taskGroupId: String? = null,
    /** Position arranged on the website; tasks without one come after, newest first. */
    val sortOrder: Double? = null,
    /** Files on the task (they live in Google Drive). */
    @ColumnInfo(defaultValue = "[]") val files: List<org.ananthan.notes.files.TaskFile> = emptyList(),
)

/** One of your own task groups ("My groups"), kept on the phone so headings show offline. */
@Entity(tableName = "my_groups")
data class MyGroup(@PrimaryKey val id: String, val name: String)

/**
 * Unsent task changes. A [create] sends the whole task as it is at send time. Otherwise only
 * what changed is sent: [done], checklist [ticks] by website id, [addedItems] (phone keys), and
 * [edited] field names. [version] goes up on every change, so a sync can tell if more happened meanwhile.
 */
@Entity(tableName = "task_outbox", primaryKeys = ["taskId"])
data class PendingTaskOp(
    val taskId: String,
    val create: Boolean = false,
    val done: Boolean? = null,
    val ticks: Map<String, Boolean> = emptyMap(),
    val addedItems: List<String> = emptyList(),
    val edited: Set<String> = emptySet(),
    val version: Int = 0,
    val failed: Boolean = false,
    val error: String? = null,
)

@Dao
interface TaskDao {
    @Query("SELECT * FROM tasks") fun all(): Flow<List<TaskEntity>>
    @Query("SELECT * FROM tasks") suspend fun list(): List<TaskEntity>
    @Query("SELECT * FROM tasks WHERE sourcePageId = :pageId") fun forPage(pageId: String): Flow<List<TaskEntity>>
    @Query("SELECT * FROM tasks WHERE id = :id") suspend fun get(id: String): TaskEntity?
    @Query("SELECT * FROM tasks WHERE id = :id") fun observe(id: String): Flow<TaskEntity?>
    @Upsert suspend fun upsert(items: List<TaskEntity>)
    @Query("DELETE FROM tasks WHERE id = :id") suspend fun delete(id: String)

    @Query("SELECT * FROM task_outbox") suspend fun ops(): List<PendingTaskOp>
    @Query("SELECT * FROM task_outbox WHERE taskId = :id") suspend fun op(id: String): PendingTaskOp?
    @Upsert suspend fun upsertOp(op: PendingTaskOp)
    @Query("DELETE FROM task_outbox WHERE taskId = :id") suspend fun deleteOp(id: String)
    @Query("SELECT COUNT(*) FROM task_outbox") fun opCount(): Flow<Int>

    @Query("SELECT * FROM my_groups") fun groups(): Flow<List<MyGroup>>
    @Query("DELETE FROM my_groups") suspend fun clearGroups()
    @Upsert suspend fun upsertGroups(items: List<MyGroup>)
}

/** The page (and tab) a new task comes from. */
data class PageLink(val pageId: String, val pageTitle: String, val tabKey: String?, val tabName: String?)
