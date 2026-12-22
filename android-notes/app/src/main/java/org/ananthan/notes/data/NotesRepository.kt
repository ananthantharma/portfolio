package org.ananthan.notes.data

import androidx.room.withTransaction
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import java.util.UUID
import org.ananthan.notes.api.NotebookDto
import org.ananthan.notes.api.NotesRemote
import org.ananthan.notes.api.PageDto
import org.ananthan.notes.api.SectionDto
import org.ananthan.notes.html.EditableHtml
import org.ananthan.notes.html.HtmlText

/**
 * The app's view of the notes: screens read the local store (instant, offline) and ask for a
 * refresh from the website when online. The website stays the source of truth.
 */
open class NotesRepository(
    val db: NotesDb,
    val files: TabFiles,
    val remote: NotesRemote,
    private val now: () -> Long = System::currentTimeMillis,
) {
    fun notebooks(): Flow<List<NotebookEntity>> = db.notebooks().all()
    fun sections(notebookId: String): Flow<List<SectionEntity>> = db.sections().inNotebook(notebookId)
    fun sectionPages(sectionId: String): Flow<List<PageEntity>> = db.pages().inSection(sectionId)
    fun rootPages(notebookId: String): Flow<List<PageEntity>> = db.pages().inNotebookRoot(notebookId)
    fun page(id: String): Flow<PageWithTabs?> = db.pages().observeWithTabs(id)
    fun recent(limit: Int = 20): Flow<List<PageEntity>> = db.pages().recent(limit)
    fun starred(): Flow<List<PageEntity>> = db.pages().starred()
    fun flagged(): Flow<List<PageEntity>> = db.pages().flagged()
    fun tabHtml(pageId: String, key: String): String? = files.read(pageId, key)
    suspend fun hasPage(id: String): Boolean = db.pages().get(id) != null

    fun pendingCount(): Flow<Int> = db.outbox().count()

    fun syncProblems(): Flow<List<SyncProblem>> = combine(db.outbox().problems(), db.pages().allFlow()) { rows, pages ->
        val titles = pages.associate { it.id to it.title }
        rows.map { SyncProblem(it.id, titles[it.id] ?: "Note", it.error ?: "The website refused this change") }
    }

    /** Where a page and tab live now: a phone-made page's website id once synced, and its website tab for the phone's single tab. */
    private suspend fun current(pageId: String, key: String): Pair<String, String> {
        if (!pageId.startsWith(LOCAL_PREFIX)) return pageId to key
        val server = db.outbox().alias(pageId) ?: return pageId to key
        val tabs = db.pages().tabs(server)
        return server to (if (key == DEFAULT_TAB && tabs.none { it.key == key }) tabs.firstOrNull()?.key ?: key else key)
    }

    /** The website id of a page made on the phone, once it has synced (else null). */
    suspend fun resolveId(localId: String): String? = db.outbox().alias(localId)

    /**
     * Save a tab edited on the phone. The website copy is updated by sync; the page's `updatedAt`
     * at the first unsynced edit is kept, so sync can tell whether the website changed meanwhile.
     */
    suspend fun saveTabEdit(localOrServerId: String, tabKey: String, editorHtml: String) {
        // A page made on the phone may have reached the website while it was being edited: follow it there
        val (pageId, key) = current(localOrServerId, tabKey)
        val html = EditableHtml.forSaving(editorHtml)
        files.write(pageId, key, html)
        refreshLocalText(pageId)
        if (pageId.startsWith(LOCAL_PREFIX)) return
        db.withTransaction {
            val existing = db.outbox().edit(pageId)
            val base = existing?.baseUpdatedAt ?: db.pages().get(pageId)?.updatedAt
            db.outbox().upsertEdit((existing ?: PendingEdit(pageId, base)).copy(editedKeys = (existing?.editedKeys ?: emptySet()) + key, failed = false, error = null))
        }
    }

    /**
     * Star or flag a page ([field] is "isStarred" or "isFlagged"). Shown at once; sent by sync.
     * A page made on the phone and not yet sent keeps it locally only.
     */
    suspend fun setField(pageId: String, field: String, value: Boolean) {
        require(field == "isStarred" || field == "isFlagged")
        db.withTransaction {
            val page = db.pages().get(pageId) ?: return@withTransaction
            db.pages().upsert(listOf(if (field == "isStarred") page.copy(isStarred = value) else page.copy(isFlagged = value)))
            if (pageId.startsWith(LOCAL_PREFIX)) return@withTransaction
            val existing = db.outbox().edit(pageId)
            db.outbox().upsertEdit((existing ?: PendingEdit(pageId, page.updatedAt)).copy(fields = (existing?.fields ?: emptyMap()) + (field to value), failed = false, error = null))
        }
    }

    /** Make a new page on the phone (synced later). Returns its temporary id. */
    suspend fun createPage(title: String, sectionId: String?, notebookId: String?, html: String): String {
        val id = LOCAL_PREFIX + UUID.randomUUID()
        val clean = cleanTitle(title)
        val body = EditableHtml.forSaving(html)
        files.write(id, DEFAULT_TAB, body)
        val text = HtmlText.plain(body)
        db.withTransaction {
            db.pages().upsert(listOf(PageEntity(id, clean, sectionId, if (sectionId == null) notebookId else null,
                hasLocalCopy = true, isLocalOnly = true, searchText = text.take(20_000), preview = text.replace('\n', ' ').take(200),
                lastOpenedAt = now(), createdAt = null)))
            db.pages().upsertTabs(listOf(TabEntity(id, DEFAULT_TAB, clean, "#ffffff", order = 0, editable = true)))
            db.outbox().upsertCreate(PendingCreate(id, clean, sectionId, if (sectionId == null) notebookId else null, now()))
        }
        return id
    }

    private suspend fun refreshLocalText(pageId: String) {
        val page = db.pages().get(pageId) ?: return
        val texts = db.pages().tabs(pageId).map { HtmlText.plain(files.read(pageId, it.key).orEmpty()) }
        db.pages().upsert(listOf(page.copy(searchText = texts.joinToString("\n").take(20_000),
            preview = texts.firstOrNull { it.isNotBlank() }.orEmpty().replace('\n', ' ').take(200))))
    }

    suspend fun refreshNotebooks() {
        val list = remote.notebooks()
        db.withTransaction {
            db.notebooks().upsert(list.map(::toEntity))
            db.notebooks().deleteOthers(list.map { it._id })
        }
    }

    suspend fun refreshNotebook(notebookId: String) {
        val sections = remote.sections(notebookId)
        val root = remote.pagesInNotebook(notebookId)
        db.withTransaction {
            db.sections().upsert(sections.map(::toEntity))
            db.sections().deleteOthersIn(notebookId, sections.map { it._id })
        }
        mergePages(root, db.pages().listInNotebookRoot(notebookId))
    }

    suspend fun refreshSection(sectionId: String) {
        mergePages(remote.pagesInSection(sectionId), db.pages().listInSection(sectionId))
    }

    /** Flagged pages from every notebook; pages no longer flagged on the website are unflagged here. */
    suspend fun refreshFlagged() {
        val fresh = remote.flagged()
        val freshIds = fresh.map { it._id }.toSet()
        val pending = db.outbox().pendingIds().toSet()
        db.withTransaction {
            db.pages().upsert(fresh.map { mergeListItem(it, db.pages().get(it._id)) })
            db.pages().flaggedList().filter { it.id !in freshIds && it.id !in pending && !it.isLocalOnly }
                .forEach { db.pages().upsert(listOf(it.copy(isFlagged = false))) }
        }
    }

    /** Fetch a page with all its tabs and keep it on the phone. A page gone from the website is removed here. */
    suspend fun openPage(id: String) {
        val dto = remote.page(id)
        if (dto == null) {
            if (id !in db.outbox().pendingIds()) {
                db.pages().delete(id); db.pages().deleteTabs(id); files.deletePage(id)
            }
            return
        }
        storeFullPage(dto)
    }

    /** Remember that a page was just opened (for "Recent"); keeps the 20 most recent. */
    suspend fun markOpened(id: String) {
        db.pages().markOpened(id, now())
        db.pages().trimRecent(20)
    }

    suspend fun search(q: String, online: Boolean): List<PageEntity> {
        val query = q.trim()
        if (query.isEmpty()) return emptyList()
        if (!online) return db.pages().searchLocal(query)
        val found = remote.search(query)
        val existing = found.mapNotNull { db.pages().get(it._id) }.associateBy { it.id }
        val merged = found.map { mergeListItem(it, existing[it._id]) }
        db.pages().upsert(merged)
        return merged
    }

    /** Write a full page (all tab bodies) to the phone. */
    suspend fun storeFullPage(dto: PageDto) {
        val tabs = if (dto.tabs.isEmpty()) {
            listOf(Triple(DEFAULT_TAB, dto.title.ifBlank { "Note" }, dto.content) to dto.tabs.firstOrNull())
        } else dto.tabs.sortedBy { it.order }.map { Triple(it._id ?: it.title, it.title, it.content) to it }
        val texts = tabs.map { HtmlText.plain(it.first.third) }
        val text = texts.joinToString("\n")
        val preview = texts.firstOrNull { it.isNotBlank() }.orEmpty().replace('\n', ' ').take(200)
        db.outbox().edit(dto._id)?.editedKeys.orEmpty().let { edited ->
            tabs.forEach { (t, _) -> if (t.first !in edited) files.write(dto._id, t.first, t.third) }
        }
        val old = db.pages().get(dto._id)
        db.withTransaction {
            db.pages().upsert(listOf(toEntity(dto, old).copy(hasLocalCopy = true, searchText = text.take(20_000), preview = preview)))
            db.pages().deleteTabs(dto._id)
            db.pages().upsertTabs(tabs.mapIndexed { i, (t, src) ->
                TabEntity(dto._id, t.first, t.second, src?.color, src?.isImportant ?: false, src?.isFlagged ?: false, i,
                    EditableHtml.isPhoneEditable(files.read(dto._id, t.first) ?: t.third))
            })
        }
    }

    private suspend fun mergePages(fresh: List<PageDto>, current: List<PageEntity>) {
        val pending = db.outbox().pendingIds().toSet()
        val byId = current.associateBy { it.id }
        val freshIds = fresh.map { it._id }.toSet()
        db.withTransaction {
            db.pages().upsert(fresh.map { mergeListItem(it, byId[it._id]) })
            current.filter { it.id !in freshIds && it.id !in pending && !it.isLocalOnly }.forEach {
                db.pages().delete(it.id); db.pages().deleteTabs(it.id); files.deletePage(it.id)
            }
        }
    }

    /** A list entry from the website, keeping what only the phone knows (local copy, preview, recents). */
    private fun mergeListItem(dto: PageDto, old: PageEntity?): PageEntity = toEntity(dto, old)

    private fun toEntity(dto: PageDto, old: PageEntity?) = PageEntity(
        id = dto._id,
        title = dto.title,
        sectionId = dto.sectionId,
        notebookId = if (dto.sectionId == null) dto.categoryId else null,
        isStarred = dto.isStarred,
        isFlagged = dto.isFlagged,
        isImportant = dto.isImportant,
        noteDate = dto.noteDate,
        createdAt = dto.createdAt,
        updatedAt = dto.updatedAt,
        order = dto.order,
        hasLocalCopy = old?.hasLocalCopy ?: false,
        isLocalOnly = false,
        searchText = old?.searchText ?: "",
        preview = old?.preview ?: "",
        lastOpenedAt = old?.lastOpenedAt,
    )

    companion object {
        const val LOCAL_PREFIX = "local-"

        /** Titles are at most 100 characters on the website; blank becomes "Untitled". */
        fun cleanTitle(title: String): String = title.trim().ifEmpty { "Untitled" }.take(100)
    }

    private fun toEntity(dto: NotebookDto) = NotebookEntity(dto._id, dto.name, dto.color, dto.icon, dto.kind, dto.order, dto.importantCount, dto.flaggedCount)
    private fun toEntity(dto: SectionDto) = SectionEntity(dto._id, dto.categoryId, dto.name, dto.color, dto.icon, dto.order)
}
