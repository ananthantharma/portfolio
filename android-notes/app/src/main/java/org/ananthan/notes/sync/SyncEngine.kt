package org.ananthan.notes.sync

import androidx.room.withTransaction
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.ananthan.notes.api.ApiException
import org.ananthan.notes.api.AuthExpiredException
import org.ananthan.notes.api.NotesRemote
import org.ananthan.notes.api.PageDto
import org.ananthan.notes.api.TabDto
import org.ananthan.notes.data.DEFAULT_TAB
import org.ananthan.notes.data.IdAlias
import org.ananthan.notes.data.NotesDb
import org.ananthan.notes.data.NotesRepository
import org.ananthan.notes.data.PendingCreate
import org.ananthan.notes.data.PendingEdit
import org.ananthan.notes.data.TabFiles
import java.io.IOException

private const val COPY_SUFFIX = " (phone copy)"

/** "<title> (phone copy)", trimmed so the whole title fits the website's 100-character limit. */
fun phoneCopyTitle(title: String): String = title.trim().take(100 - COPY_SUFFIX.length) + COPY_SUFFIX

data class SyncReport(
    val pushed: Int = 0,
    val phoneCopies: List<String> = emptyList(),
    val failed: Int = 0,
    val authExpired: Boolean = false,
    val offline: Boolean = false,
)

/**
 * Sends the phone's unsynced changes to the website. Rules:
 * - a change is removed from the outbox only after the website accepted it;
 * - a page that changed on the website since the phone copy was taken is never overwritten:
 *   the phone version is saved as a new "(phone copy)" page in the same place;
 * - star/flag changes are sent as they are (they are not note content).
 */
class SyncEngine(
    private val db: NotesDb,
    private val files: TabFiles,
    private val remote: NotesRemote,
    private val repo: NotesRepository,
    private val onAuthExpired: suspend () -> Unit,
) {
    private val running = Mutex()

    suspend fun syncAll(): SyncReport = running.withLock {
        var report = SyncReport()
        try {
            for (c in db.outbox().creates()) report = push(c, report)
            for (e in db.outbox().edits()) report = push(e, report)
        } catch (_: AuthExpiredException) {
            onAuthExpired()
            report = report.copy(authExpired = true)
        } catch (_: ApiException) {
            // handled per item
        } catch (_: IOException) {
            report = report.copy(offline = true)
        }
        report
    }

    private suspend fun push(c: PendingCreate, report: SyncReport): SyncReport {
        val sent = files.read(c.localId, DEFAULT_TAB).orEmpty()
        val dto = try {
            remote.createPage(c.title, c.sectionId, c.notebookId, listOf(TabDto(title = c.title, content = sent, color = "#ffffff", order = 0)))
        } catch (e: ApiException) {
            db.outbox().upsertCreate(c.copy(failed = true, error = e.message))
            return report.copy(failed = report.failed + 1)
        }
        val newKey = dto.tabs.firstOrNull()?._id ?: DEFAULT_TAB
        val latest = files.read(c.localId, DEFAULT_TAB).orEmpty()
        val opened = db.pages().get(c.localId)?.lastOpenedAt
        db.withTransaction {
            db.outbox().deleteCreate(c.localId)
            db.outbox().upsertAlias(IdAlias(c.localId, dto._id))
            db.pages().delete(c.localId)
            db.pages().deleteTabs(c.localId)
        }
        files.deletePage(c.localId)
        repo.storeFullPage(dto)
        opened?.let { db.pages().markOpened(dto._id, it) }
        if (latest != sent) {
            // Typed on the phone while the page was being created: keep it as an edit of the new page
            repo.saveTabEdit(dto._id, newKey, latest)
            db.outbox().upsertEdit(db.outbox().edit(dto._id)!!.copy(baseUpdatedAt = dto.updatedAt))
        }
        return report.copy(pushed = report.pushed + 1)
    }

    private suspend fun push(e: PendingEdit, report: SyncReport): SyncReport {
        val server = remote.page(e.pageId)
        val local = db.pages().getWithTabs(e.pageId)
        val sent = e.editedKeys.associateWith { files.read(e.pageId, it).orEmpty() }
        try {
            if (server == null) {
                val title = copyEdits(e, sent, local?.page?.title ?: "Note", local?.page?.sectionId, local?.page?.notebookId, local?.tabs?.associate { it.key to it.title }.orEmpty())
                finish(e, sent, null)
                db.withTransaction { db.pages().delete(e.pageId); db.pages().deleteTabs(e.pageId) }
                files.deletePage(e.pageId)
                return report.copy(phoneCopies = report.phoneCopies + listOfNotNull(title))
            }

            var current: PageDto = server
            if (e.fields.isNotEmpty()) current = remote.updateFields(e.pageId, e.fields)

            if (sent.isEmpty()) {
                finish(e, sent, current)
                return report.copy(pushed = report.pushed + 1)
            }

            val serverHtml = { key: String -> if (key == DEFAULT_TAB && server.tabs.isEmpty()) server.content else server.tabs.firstOrNull { it._id == key }?.content }
            if (sent.all { (k, html) -> serverHtml(k) == html }) {
                finish(e, sent, current) // the website already has exactly these words (an earlier reply was lost)
                return report.copy(pushed = report.pushed + 1)
            }

            if (server.updatedAt != e.baseUpdatedAt || sent.keys.any { serverHtml(it) == null }) {
                val title = copyEdits(e, sent, local?.page?.title ?: server.title, server.sectionId, if (server.sectionId == null) server.categoryId else null,
                    local?.tabs?.associate { it.key to it.title }.orEmpty())
                finish(e, sent, current)
                return report.copy(phoneCopies = report.phoneCopies + listOfNotNull(title))
            }

            val tabs = if (server.tabs.isEmpty()) {
                listOf(TabDto(_id = null, title = server.title, content = sent[DEFAULT_TAB].orEmpty(), color = "#ffffff",
                    isImportant = server.isImportant, isFlagged = server.isFlagged, order = 0))
            } else server.tabs.map { t -> sent[t._id]?.let { t.copy(content = it) } ?: t }
            current = remote.updateTabs(e.pageId, tabs)
            finish(e, sent, current)
            return report.copy(pushed = report.pushed + 1)
        } catch (ex: ApiException) {
            db.outbox().upsertEdit(e.copy(failed = true, error = ex.message))
            return report.copy(failed = report.failed + 1)
        }
    }

    /** Save the phone's edited tabs as a new page beside the original. Returns its title. */
    private suspend fun copyEdits(e: PendingEdit, sent: Map<String, String>, title: String, sectionId: String?, notebookId: String?, tabTitles: Map<String, String>): String? {
        if (sent.isEmpty()) return null
        val copyTitle = phoneCopyTitle(title)
        val tabs = sent.entries.mapIndexed { i, (k, html) -> TabDto(title = tabTitles[k] ?: title, content = html, color = "#ffffff", order = i) }
        val copy = remote.createPage(copyTitle, sectionId, notebookId, tabs)
        repo.storeFullPage(copy)
        return copyTitle
    }

    /**
     * Clear what was sent. A tab typed into again during the sync stays pending, now based on
     * the website's new version (which includes the phone's earlier words).
     */
    private suspend fun finish(e: PendingEdit, sent: Map<String, String>, saved: PageDto?) {
        db.withTransaction {
            val now = db.outbox().edit(e.pageId)
            val stillEdited = now?.editedKeys.orEmpty().filter { k -> k !in sent || files.read(e.pageId, k).orEmpty() != sent[k] }.toSet()
            val newFields = now?.fields.orEmpty().filter { (k, v) -> e.fields[k] != v }
            if (stillEdited.isEmpty() && newFields.isEmpty()) db.outbox().deleteEdit(e.pageId)
            else db.outbox().upsertEdit(PendingEdit(e.pageId, saved?.updatedAt ?: now?.baseUpdatedAt, stillEdited, newFields))
        }
        if (saved != null) repo.storeFullPage(saved)
    }
}
