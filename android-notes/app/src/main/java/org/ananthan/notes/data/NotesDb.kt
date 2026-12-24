package org.ananthan.notes.data

import androidx.room.Dao
import androidx.room.Database
import androidx.room.Query
import androidx.room.RoomDatabase
import androidx.room.Transaction
import androidx.room.TypeConverter
import androidx.room.TypeConverters
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.SetSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.Json

@Database(
    entities = [NotebookEntity::class, SectionEntity::class, PageEntity::class, TabEntity::class, PendingEdit::class, PendingCreate::class, IdAlias::class, org.ananthan.notes.tasks.TaskEntity::class, org.ananthan.notes.tasks.MyGroup::class, org.ananthan.notes.tasks.PendingTaskOp::class, org.ananthan.notes.files.PendingUpload::class, org.ananthan.notes.remember.ParkedItem::class, org.ananthan.notes.records.RecordEntity::class],
    version = 4,
    exportSchema = true,
)
@TypeConverters(Converters::class)
abstract class NotesDb : RoomDatabase() {
    abstract fun notebooks(): NotebookDao
    abstract fun sections(): SectionDao
    abstract fun pages(): PageDao
    abstract fun outbox(): OutboxDao
    abstract fun tasks(): org.ananthan.notes.tasks.TaskDao
    abstract fun files(): org.ananthan.notes.files.FileDao
    abstract fun parked(): org.ananthan.notes.remember.ParkedDao
    abstract fun records(): org.ananthan.notes.records.RecordDao

    companion object {
        /** Version 2: files on tasks, and the queue of files waiting to upload. */
        val MIGRATION_1_2 = object : androidx.room.migration.Migration(1, 2) {
            override fun migrate(db: androidx.sqlite.db.SupportSQLiteDatabase) {
                MIGRATION_1_2_SQL.forEach(db::execSQL)
            }
        }
        /** Version 3: the Remember list. */
        val MIGRATION_2_3 = object : androidx.room.migration.Migration(2, 3) {
            override fun migrate(db: androidx.sqlite.db.SupportSQLiteDatabase) {
                db.execSQL("CREATE TABLE IF NOT EXISTS `parked` (`id` TEXT NOT NULL, `text` TEXT NOT NULL, `imagePath` TEXT, `createdAt` INTEGER NOT NULL, `serverId` TEXT, `files` TEXT NOT NULL, `textDirty` INTEGER NOT NULL, `deletedAt` INTEGER, PRIMARY KEY(`id`))")
            }
        }
        /** Version 4: contacts and bookmarks from the website. */
        val MIGRATION_3_4 = object : androidx.room.migration.Migration(3, 4) {
            override fun migrate(db: androidx.sqlite.db.SupportSQLiteDatabase) {
                db.execSQL("CREATE TABLE IF NOT EXISTS `records` (`id` TEXT NOT NULL, `kind` TEXT NOT NULL, `serverId` TEXT, `data` TEXT NOT NULL, `dirty` TEXT NOT NULL, `deletedAt` INTEGER, `updatedAt` INTEGER NOT NULL, PRIMARY KEY(`id`))")
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_records_kind` ON `records` (`kind`)")
            }
        }
        val MIGRATIONS = arrayOf(MIGRATION_1_2, MIGRATION_2_3, MIGRATION_3_4)
    }
}

internal val MIGRATION_1_2_SQL = listOf(
    "ALTER TABLE `tasks` ADD COLUMN `files` TEXT NOT NULL DEFAULT '[]'",
    "CREATE TABLE IF NOT EXISTS `pending_uploads` (`id` TEXT NOT NULL, `kind` TEXT NOT NULL, `targetId` TEXT NOT NULL, `path` TEXT NOT NULL, `name` TEXT NOT NULL, `mime` TEXT NOT NULL, `size` INTEGER NOT NULL, `addedAt` INTEGER NOT NULL, `failed` INTEGER NOT NULL, `error` TEXT, PRIMARY KEY(`id`))",
)

class Converters {
    private val set = SetSerializer(String.serializer())
    private val map = MapSerializer(String.serializer(), Boolean.serializer())
    @TypeConverter fun fromSet(v: Set<String>): String = Json.encodeToString(set, v)
    @TypeConverter fun toSet(v: String): Set<String> = Json.decodeFromString(set, v)
    @TypeConverter fun fromMap(v: Map<String, Boolean>): String = Json.encodeToString(map, v)
    @TypeConverter fun toMap(v: String): Map<String, Boolean> = Json.decodeFromString(map, v)
    private val subs: kotlinx.serialization.KSerializer<List<org.ananthan.notes.tasks.Subtask>> = ListSerializer(org.ananthan.notes.tasks.Subtask.serializer())
    private val strings: kotlinx.serialization.KSerializer<List<String>> = ListSerializer(String.serializer())
    @TypeConverter fun fromSubs(v: List<org.ananthan.notes.tasks.Subtask>): String = Json.encodeToString(subs, v)
    @TypeConverter fun toSubs(v: String): List<org.ananthan.notes.tasks.Subtask> = Json.decodeFromString(subs, v)
    private val taskFiles: kotlinx.serialization.KSerializer<List<org.ananthan.notes.files.TaskFile>> = ListSerializer(org.ananthan.notes.files.TaskFile.serializer())
    @TypeConverter fun fromTaskFiles(v: List<org.ananthan.notes.files.TaskFile>): String = Json.encodeToString(taskFiles, v)
    @TypeConverter fun toTaskFiles(v: String): List<org.ananthan.notes.files.TaskFile> = Json.decodeFromString(taskFiles, v)
    @TypeConverter fun fromStrings(v: List<String>): String = Json.encodeToString(strings, v)
    @TypeConverter fun toStrings(v: String): List<String> = Json.decodeFromString(strings, v)
}

@Dao
interface NotebookDao {
    @Query("SELECT * FROM notebooks ORDER BY `order`, name") fun all(): Flow<List<NotebookEntity>>
    @Query("SELECT * FROM notebooks ORDER BY `order`, name") suspend fun list(): List<NotebookEntity>
    @Upsert suspend fun upsert(items: List<NotebookEntity>)
    @Query("DELETE FROM notebooks WHERE id NOT IN (:keep)") suspend fun deleteOthers(keep: List<String>)
    @Query("SELECT * FROM notebooks WHERE id = :id") suspend fun get(id: String): NotebookEntity?
}

@Dao
interface SectionDao {
    @Query("SELECT * FROM sections WHERE notebookId = :notebookId ORDER BY `order`, name") fun inNotebook(notebookId: String): Flow<List<SectionEntity>>
    @Query("SELECT * FROM sections WHERE notebookId = :notebookId ORDER BY `order`, name") suspend fun listInNotebook(notebookId: String): List<SectionEntity>
    @Query("SELECT * FROM sections WHERE id = :id") suspend fun get(id: String): SectionEntity?
    @Query("SELECT * FROM sections WHERE id = :id") fun observe(id: String): Flow<SectionEntity?>
    @Query("SELECT COUNT(*) FROM sections WHERE notebookId = :notebookId") fun countIn(notebookId: String): Flow<Int>
    @Upsert suspend fun upsert(items: List<SectionEntity>)
    @Query("DELETE FROM sections WHERE notebookId = :notebookId AND id NOT IN (:keep)") suspend fun deleteOthersIn(notebookId: String, keep: List<String>)
}

@Dao
interface PageDao {
    @Query("SELECT * FROM pages WHERE sectionId = :sectionId ORDER BY `order`, title") fun inSection(sectionId: String): Flow<List<PageEntity>>
    @Query("SELECT * FROM pages WHERE sectionId IS NULL AND notebookId = :notebookId ORDER BY `order`, title") fun inNotebookRoot(notebookId: String): Flow<List<PageEntity>>
    @Query("SELECT * FROM pages WHERE sectionId = :sectionId") suspend fun listInSection(sectionId: String): List<PageEntity>
    @Query("SELECT * FROM pages WHERE sectionId IS NULL AND notebookId = :notebookId") suspend fun listInNotebookRoot(notebookId: String): List<PageEntity>
    @Query("SELECT * FROM pages WHERE id = :id") suspend fun get(id: String): PageEntity?
    @Transaction @Query("SELECT * FROM pages WHERE id = :id") fun observeWithTabs(id: String): Flow<PageWithTabs?>
    @Transaction @Query("SELECT * FROM pages WHERE id = :id") suspend fun getWithTabs(id: String): PageWithTabs?
    @Query("SELECT * FROM pages WHERE title LIKE '%' || :q || '%' OR searchText LIKE '%' || :q || '%' ORDER BY updatedAt DESC LIMIT 100") suspend fun searchLocal(q: String): List<PageEntity>
    @Query("SELECT * FROM pages WHERE lastOpenedAt IS NOT NULL ORDER BY lastOpenedAt DESC LIMIT :limit") fun recent(limit: Int): Flow<List<PageEntity>>
    @Query("SELECT * FROM pages WHERE isStarred = 1 ORDER BY updatedAt DESC") fun starred(): Flow<List<PageEntity>>
    @Query("SELECT * FROM pages WHERE isFlagged = 1 ORDER BY updatedAt DESC") fun flagged(): Flow<List<PageEntity>>
    @Query("SELECT * FROM pages WHERE isFlagged = 1") suspend fun flaggedList(): List<PageEntity>
    @Query("SELECT * FROM pages") fun allFlow(): Flow<List<PageEntity>>
    @Upsert suspend fun upsert(items: List<PageEntity>)
    @Query("DELETE FROM pages WHERE id = :id") suspend fun delete(id: String)
    @Query("SELECT * FROM tabs WHERE pageId = :pageId ORDER BY `order`") suspend fun tabs(pageId: String): List<TabEntity>
    @Upsert suspend fun upsertTabs(items: List<TabEntity>)
    @Query("DELETE FROM tabs WHERE pageId = :pageId") suspend fun deleteTabs(pageId: String)
    @Query("UPDATE pages SET lastOpenedAt = :at WHERE id = :id") suspend fun markOpened(id: String, at: Long)
    @Query("UPDATE pages SET lastOpenedAt = NULL WHERE id NOT IN (SELECT id FROM pages WHERE lastOpenedAt IS NOT NULL ORDER BY lastOpenedAt DESC LIMIT :keep)") suspend fun trimRecent(keep: Int)
}

@Dao
interface OutboxDao {
    @Query("SELECT * FROM pending_edits") suspend fun edits(): List<PendingEdit>
    @Query("SELECT * FROM pending_edits WHERE pageId = :pageId") suspend fun edit(pageId: String): PendingEdit?
    @Upsert suspend fun upsertEdit(e: PendingEdit)
    @Query("DELETE FROM pending_edits WHERE pageId = :pageId") suspend fun deleteEdit(pageId: String)
    @Query("SELECT * FROM pending_creates ORDER BY createdAt") suspend fun creates(): List<PendingCreate>
    @Query("SELECT * FROM pending_creates WHERE localId = :id") suspend fun create(id: String): PendingCreate?
    @Upsert suspend fun upsertCreate(c: PendingCreate)
    @Query("DELETE FROM pending_creates WHERE localId = :id") suspend fun deleteCreate(id: String)
    @Query("SELECT pageId FROM pending_edits UNION SELECT localId FROM pending_creates") suspend fun pendingIds(): List<String>
    @Upsert suspend fun upsertAlias(a: IdAlias)
    @Query("SELECT serverId FROM id_aliases WHERE localId = :localId") suspend fun alias(localId: String): String?
    @Query("SELECT (SELECT COUNT(*) FROM pending_edits) + (SELECT COUNT(*) FROM pending_creates)") fun count(): Flow<Int>
    @Query("SELECT pageId AS id, error FROM pending_edits WHERE failed = 1 UNION ALL SELECT localId AS id, error FROM pending_creates WHERE failed = 1") fun problems(): Flow<List<ProblemRow>>
}

data class ProblemRow(val id: String, val error: String?)
