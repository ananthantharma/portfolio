package org.ananthan.notes.api

import kotlinx.serialization.KSerializer
import kotlinx.serialization.descriptors.PrimitiveKind
import kotlinx.serialization.descriptors.PrimitiveSerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonPrimitive

/**
 * A reference to another record. The website sends it as an id string, null, or — when the
 * server "populates" it — the whole record object; all three become the id (or null).
 */
object RefIdSerializer : KSerializer<String?> {
    override val descriptor = PrimitiveSerialDescriptor("RefId", PrimitiveKind.STRING)

    override fun deserialize(decoder: Decoder): String? {
        val el = (decoder as JsonDecoder).decodeJsonElement()
        return when (el) {
            is JsonNull -> null
            is JsonPrimitive -> el.content
            is JsonObject -> el["_id"]?.jsonPrimitive?.content
            else -> null
        }
    }

    override fun serialize(encoder: Encoder, value: String?) {
        if (value == null) encoder.encodeNull() else encoder.encodeString(value)
    }
}
