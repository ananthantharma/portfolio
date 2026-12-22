package org.ananthan.notes.data

import org.ananthan.notes.api.ApiException
import org.ananthan.notes.api.AuthExpiredException
import org.ananthan.notes.api.NotebookDto
import org.ananthan.notes.api.NotesRemote
import org.ananthan.notes.api.PageDto
import org.ananthan.notes.api.SectionDto
import org.ananthan.notes.api.TabDto
import java.io.IOException

/** In-memory website for tests. Set [offline] or [signedOut] to make calls fail. */
class FakeRemote : NotesRemote {
    val notebooks = mutableListOf<NotebookDto>()
    val sections = mutableListOf<SectionDto>()
    val pages = linkedMapOf<String, PageDto>()
    var offline = false
    var signedOut = false
    var createFails: ApiException? = null
    /** Runs while a PUT is "in flight" (to simulate typing during sync). */
    var duringPut: (suspend () -> Unit)? = null
    val puts = mutableListOf<Pair<String, List<TabDto>>>()
    val posts = mutableListOf<PageDto>()
    val fieldPuts = mutableListOf<Pair<String, Map<String, Boolean>>>()
    val searches = mutableListOf<String>()
    private var nextId = 1
    private var clock = 1000

    fun stamp() = "2026-12-22T10:${(clock++ % 60).toString().padStart(2, '0')}:00.${clock}Z"

    private fun gate() {
        if (offline) throw IOException("offline")
        if (signedOut) throw AuthExpiredException()
    }

    fun summary(p: PageDto) = p.copy(content = "", tabs = p.tabs.map { it.copy(content = "") })

    override suspend fun notebooks(): List<NotebookDto> { gate(); return notebooks.toList() }
    override suspend fun sections(notebookId: String) = run { gate(); sections.filter { it.categoryId == notebookId } }
    override suspend fun pagesInSection(sectionId: String) = run { gate(); pages.values.filter { it.sectionId == sectionId }.map(::summary) }
    override suspend fun pagesInNotebook(notebookId: String) = run { gate(); pages.values.filter { it.sectionId == null && it.categoryId == notebookId }.map(::summary) }
    override suspend fun flagged() = run { gate(); pages.values.filter { it.isFlagged || it.tabs.any { t -> t.isFlagged } }.map(::summary) }
    override suspend fun page(id: String): PageDto? { gate(); return pages[id] }
    override suspend fun search(query: String) = run { gate(); searches += query; pages.values.filter { it.title.contains(query, true) || it.tabs.any { t -> t.content.contains(query, true) } }.map(::summary) }

    override suspend fun updateTabs(id: String, tabs: List<TabDto>): PageDto {
        gate()
        val p = pages[id] ?: throw ApiException(404, "Page not found")
        puts += id to tabs
        duringPut?.let { duringPut = null; it() }
        val saved = p.copy(tabs = tabs.mapIndexed { i, t -> t.copy(_id = t._id ?: "tab${nextId++}", order = t.order.takeIf { it != 0 } ?: i) }, updatedAt = stamp())
        pages[id] = saved
        return saved
    }

    override suspend fun updateFields(id: String, fields: Map<String, Boolean>): PageDto {
        gate()
        val p = pages[id] ?: throw ApiException(404, "Page not found")
        fieldPuts += id to fields
        val saved = p.copy(isStarred = fields["isStarred"] ?: p.isStarred, isFlagged = fields["isFlagged"] ?: p.isFlagged, updatedAt = stamp())
        pages[id] = saved
        return saved
    }

    override suspend fun createPage(title: String, sectionId: String?, notebookId: String?, tabs: List<TabDto>): PageDto {
        gate()
        createFails?.let { throw it }
        if (title.length > 100) throw ApiException(400, "Title cannot be more than 100 characters")
        val id = "srv${nextId++}"
        val p = PageDto(_id = id, title = title, sectionId = sectionId, categoryId = if (sectionId == null) notebookId else null,
            tabs = tabs.mapIndexed { i, t -> t.copy(_id = "tab${nextId++}", order = i) }, createdAt = stamp(), updatedAt = stamp())
        pages[id] = p
        posts += p
        return p
    }

    override suspend fun account() = "me@example.test"
}
