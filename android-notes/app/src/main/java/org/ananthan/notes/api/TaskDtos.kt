package org.ananthan.notes.api

import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.descriptors.PrimitiveKind
import kotlinx.serialization.descriptors.PrimitiveSerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonPrimitive

val PRIORITIES = listOf("High", "Medium", "Low", "None")

/** The website's priority, or "None" for anything it doesn't recognise. */
object PrioritySerializer : KSerializer<String> {
    override val descriptor = PrimitiveSerialDescriptor("Priority", PrimitiveKind.STRING)
    override fun deserialize(decoder: Decoder): String = decoder.decodeString().takeIf { it in PRIORITIES } ?: "None"
    override fun serialize(encoder: Encoder, value: String) = encoder.encodeString(value)
}

@Serializable
data class SubtaskDto(val _id: String? = null, val title: String, val isCompleted: Boolean = false)

/** A task (to-do) as the website stores it; only the fields the phone uses. */
@Serializable
data class TaskDto(
    val _id: String,
    val title: String,
    @Serializable(with = PrioritySerializer::class) val priority: String = "None",
    val dueDate: String? = null,
    val notes: String? = null,
    val isCompleted: Boolean = false,
    val status: String? = null,
    val completedAt: String? = null,
    val subtasks: List<SubtaskDto> = emptyList(),
    /** An id, or the page itself ({_id, title, …}) when the website fills it in. */
    @Serializable(with = RawSerializer::class) val sourcePageId: JsonElement? = null,
    val tabId: String? = null,
    val tabName: String? = null,
    val createdAt: String? = null,
    val updatedAt: String? = null,
    /** The vendor, project or person the task is linked to ({_id, name} when filled in), which heads its group. */
    @Serializable(with = RawSerializer::class) val vendorSectionId: JsonElement? = null,
    /** One of your own groups ("My groups"), for tasks not linked to a vendor or project. */
    @Serializable(with = RefIdSerializer::class) val taskGroupId: String? = null,
    /** Position you arranged on the website. */
    val order: Double? = null,
    /** Files on the task (without their contents). */
    val attachments: List<TaskFileDto> = emptyList(),
) {
    val done: Boolean get() = isCompleted || status == "done"
    val vendorId: String? get() = when (val v = vendorSectionId) {
        is JsonPrimitive -> v.content.takeIf { v.isString }
        is JsonObject -> v["_id"]?.jsonPrimitive?.content
        else -> null
    }
    val vendorName: String? get() = (vendorSectionId as? JsonObject)?.get("name")?.jsonPrimitive?.content
    val linkedPageId: String? get() = when (val p = sourcePageId) {
        is JsonPrimitive -> p.content.takeIf { p.isString }
        is JsonObject -> p["_id"]?.jsonPrimitive?.content
        else -> null
    }
    val linkedPageTitle: String? get() = (sourcePageId as? JsonObject)?.get("title")?.jsonPrimitive?.content
    /** The due day as "yyyy-MM-dd" (the website saves dates at midnight UTC). */
    val dueDay: String? get() = dueDate?.takeIf { it.length >= 10 }?.take(10)
}

/** Keeps a JSON value as it is. */
object RawSerializer : KSerializer<JsonElement?> {
    override val descriptor = PrimitiveSerialDescriptor("Raw", PrimitiveKind.STRING)
    override fun deserialize(decoder: Decoder): JsonElement? = (decoder as JsonDecoder).decodeJsonElement()
    override fun serialize(encoder: Encoder, value: JsonElement?) = throw UnsupportedOperationException()
}

/** Body of POST /api/todos. Null fields are left out. */
@Serializable
data class NewTaskBody(
    val title: String,
    val priority: String = "None",
    val dueDate: String? = null,
    val notes: String? = null,
    val subtasks: List<SubtaskDto> = emptyList(),
    val sourcePageId: String? = null,
    val tabId: String? = null,
    val tabName: String? = null,
    val isCompleted: Boolean? = null,
)

/** Body of PUT /api/todos/[id]: only the fields set here are sent. `dueDate = ""` clears it. */
@Serializable
data class TaskChanges(
    val title: String? = null,
    val priority: String? = null,
    val dueDate: String? = null,
    val notes: String? = null,
    val isCompleted: Boolean? = null,
    val subtasks: List<SubtaskDto>? = null,
)

/** A task Gemini proposed from something you said; you review it before it is saved. */
@Serializable
data class DraftTask(
    val title: String,
    val notes: String = "",
    @Serializable(with = PrioritySerializer::class) val priority: String = "None",
    val dueDate: String? = null,
    val subtasks: List<String> = emptyList(),
    /** False when made on the phone without Gemini (offline, or Gemini failed). */
    @kotlinx.serialization.Transient val fromGemini: Boolean = true,
)

@Serializable internal data class VoiceBody(val text: String, val today: String, val timeZone: String)
@Serializable internal data class VoiceReply(val tasks: List<DraftTask> = emptyList())

/** One of your own task groups ("My groups" on the website). */
@Serializable
data class TaskGroupDto(val _id: String, val name: String)
