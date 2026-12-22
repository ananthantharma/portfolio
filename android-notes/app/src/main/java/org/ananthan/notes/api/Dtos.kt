package org.ananthan.notes.api

import kotlinx.serialization.Serializable

/** A notebook ("category" on the website). */
@Serializable
data class NotebookDto(
    val _id: String,
    val name: String,
    val color: String? = null,
    val icon: String? = null,
    val kind: String? = null,
    val order: Int = 0,
    val importantCount: Int = 0,
    val flaggedCount: Int = 0,
)

@Serializable
data class SectionDto(
    val _id: String,
    val name: String,
    val color: String? = null,
    val icon: String? = null,
    @Serializable(with = RefIdSerializer::class) val categoryId: String? = null,
    val order: Int = 0,
)

@Serializable
data class TabDto(
    val _id: String? = null,
    val title: String,
    val content: String = "",
    val color: String? = null,
    val isImportant: Boolean = false,
    val isFlagged: Boolean = false,
    val order: Int = 0,
)

@Serializable
data class PageDto(
    val _id: String,
    val title: String = "",
    val content: String = "",
    val tabs: List<TabDto> = emptyList(),
    @Serializable(with = RefIdSerializer::class) val sectionId: String? = null,
    @Serializable(with = RefIdSerializer::class) val categoryId: String? = null,
    val isStarred: Boolean = false,
    val isFlagged: Boolean = false,
    val isImportant: Boolean = false,
    val noteDate: String? = null,
    val createdAt: String? = null,
    val updatedAt: String? = null,
    val order: Int = 0,
    /** Only on search results: "page", "section" or "category". */
    val type: String? = null,
)

@Serializable
internal data class Envelope<T>(val success: Boolean = true, val data: T? = null, val error: String? = null)

@Serializable
internal data class SessionDto(val user: SessionUser? = null)

@Serializable
internal data class SessionUser(val email: String? = null)

@Serializable
internal data class TabsBody(val tabs: List<TabDto>)

@Serializable
internal data class CreatePageBody(
    val title: String,
    val sectionId: String? = null,
    val categoryId: String? = null,
    val tabs: List<TabDto>,
)
