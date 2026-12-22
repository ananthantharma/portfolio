package org.ananthan.notes.data

import androidx.room.Embedded
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Relation

/** Key of the single tab shown for pages that have no tabs (their body is the legacy `content`). */
const val DEFAULT_TAB = "default"

@Entity(tableName = "notebooks", primaryKeys = ["id"])
data class NotebookEntity(
    val id: String,
    val name: String,
    val color: String? = null,
    val icon: String? = null,
    val kind: String? = null,
    val order: Int = 0,
    val importantCount: Int = 0,
    val flaggedCount: Int = 0,
)

@Entity(tableName = "sections", primaryKeys = ["id"], indices = [Index("notebookId")])
data class SectionEntity(
    val id: String,
    val notebookId: String?,
    val name: String,
    val color: String? = null,
    val icon: String? = null,
    val order: Int = 0,
)

@Entity(tableName = "pages", primaryKeys = ["id"], indices = [Index("sectionId"), Index("notebookId")])
data class PageEntity(
    val id: String,
    val title: String,
    val sectionId: String? = null,
    /** Set only for pages that sit directly in a notebook (no section). */
    val notebookId: String? = null,
    val isStarred: Boolean = false,
    val isFlagged: Boolean = false,
    val isImportant: Boolean = false,
    val noteDate: String? = null,
    val createdAt: String? = null,
    val updatedAt: String? = null,
    val order: Int = 0,
    /** All tabs are stored on the phone (readable offline). */
    val hasLocalCopy: Boolean = false,
    /** Created on the phone and not yet on the website. */
    val isLocalOnly: Boolean = false,
    /** Plain text of all tabs, at most 20 000 characters (offline search). */
    val searchText: String = "",
    /** First words of the note, for list previews. */
    val preview: String = "",
    /** When it was last opened on this phone (epoch ms), for "Recent". */
    val lastOpenedAt: Long? = null,
)

/** A tab's details; its HTML lives in [TabFiles] (it can be megabytes). */
@Entity(tableName = "tabs", primaryKeys = ["pageId", "key"])
data class TabEntity(
    val pageId: String,
    /** Website tab id, or [DEFAULT_TAB]. */
    val key: String,
    val title: String,
    val color: String? = null,
    val isImportant: Boolean = false,
    val isFlagged: Boolean = false,
    val order: Int = 0,
    /** The phone editor can change it without losing anything. */
    val editable: Boolean = false,
)

data class PageWithTabs(
    @Embedded val page: PageEntity,
    @Relation(parentColumn = "id", entityColumn = "pageId") val tabsUnsorted: List<TabEntity>,
) {
    val tabs: List<TabEntity> get() = tabsUnsorted.sortedBy { it.order }
}

/** Unsynced edits to one page. The edited HTML is the page's current local files for [editedKeys]. */
@Entity(tableName = "pending_edits", primaryKeys = ["pageId"])
data class PendingEdit(
    val pageId: String,
    /** The website's `updatedAt` when the phone copy was taken; a different value means it changed there. */
    val baseUpdatedAt: String?,
    val editedKeys: Set<String> = emptySet(),
    /** Star/flag changes to send; never cause a phone copy. */
    val fields: Map<String, Boolean> = emptyMap(),
    val failed: Boolean = false,
    val error: String? = null,
)

/** A page made on the phone, waiting to be created on the website. HTML in [TabFiles] under [localId]. */
@Entity(tableName = "pending_creates", primaryKeys = ["localId"])
data class PendingCreate(
    val localId: String,
    val title: String,
    val sectionId: String?,
    val notebookId: String?,
    val createdAt: Long,
    val failed: Boolean = false,
    val error: String? = null,
)

/** A phone-made page's temporary id and the id the website gave it, so open screens can follow it. */
@Entity(tableName = "id_aliases", primaryKeys = ["localId"])
data class IdAlias(val localId: String, val serverId: String)

/** A sync item that the website refused; shown to the user, kept on the phone. */
data class SyncProblem(val id: String, val title: String, val error: String)
