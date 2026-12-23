package org.ananthan.notes.api

import kotlinx.serialization.Serializable
import java.io.File

/** A file on a Remember item, kept on the website. */
@Serializable
data class RememberFileDto(val id: String, val name: String, val mime: String, val size: Long = 0) {
    val isPicture get() = mime in setOf("image/jpeg", "image/png", "image/gif", "image/webp")
}

/** One parked item on the website (/api/remember). [clientId] is the phone's id when the phone parked it. */
@Serializable
data class RememberDto(
    val id: String,
    val clientId: String? = null,
    val text: String = "",
    val files: List<RememberFileDto> = emptyList(),
    val createdAt: String,
    val updatedAt: String = createdAt,
)

interface RememberRemote {
    suspend fun rememberList(): List<RememberDto>
    /** Parks words and an optional picture. The same [clientId] again returns the first copy. */
    suspend fun park(clientId: String, text: String, picture: File?): RememberDto
    suspend fun editRemember(id: String, text: String): RememberDto
    /** Succeeds when the item is already gone. */
    suspend fun deleteRemember(id: String)
    suspend fun rememberFile(id: String, fileId: String): ByteArray
}
