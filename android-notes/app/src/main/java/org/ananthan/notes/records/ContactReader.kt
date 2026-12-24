package org.ananthan.notes.records

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject

/** The website's choices (src/lib/contact-constants.ts): the website refuses any other value. */
val CONTACT_POSITIONS = listOf(
    "C-Suite / Executive", "Vice President (VP)", "Director", "Manager", "Senior / Lead",
    "Individual Contributor / Specialist", "Entry Level / Associate", "Intern / Trainee", "Consultant / Freelance",
)
val CONTACT_DEPARTMENTS = listOf(
    "Cloud & Platform Operations", "Commercial & Finance", "Cyber Security (IT/OT)", "Digital Systems / AI", "Enterprise Architecture",
    "Finance & Capital Accounting", "Governance & Legal", "Human Resources (Onboarding/Offboarding)",
    "Information Management (Data Privacy/Disposal)", "Infrastructure & Field Support", "Internal Audit", "IT & Technical Operations",
    "Legal & Contract Management", "Nuclear & Regulatory", "Nuclear (Operations)", "Nuclear Safety & Regulatory Compliance",
    "Original Equipment Manufacturers (OEMs)", "Privacy", "Project Management (Capital Projects)", "Reporting & Data Analytics",
    "Strategic Sourcing / Procurement", "Tax", "Value-Added Resellers (VARs)",
)

/**
 * What Gemini is asked, the same as the website's "paste a contact" (ContactListModal): a JSON object
 * with the contact's fields, the role and department picked from the website's lists.
 * [text] is what was pasted; without it, the picture sent alongside is the only source.
 */
fun contactPrompt(text: String?): String {
    val from = if (text.isNullOrBlank()) "the attached screenshot (an email signature, a business card, a profile or a message)"
        else "the following text" + " (and the attached screenshot, if there is one)"
    val ask = "Extract contact information from $from and return ONLY a JSON object with these fields (use empty string if not found): " +
        "name, company, phone, email, notes, position (MUST be one of: ${CONTACT_POSITIONS.joinToString(", ")}), " +
        "department (MUST be one of: ${CONTACT_DEPARTMENTS.joinToString(", ")}), type (\"Internal\" or \"External\"). " +
        "Pick the closest matching position and department from those lists. Do NOT wrap in markdown code blocks. Return ONLY the raw JSON object, nothing else."
    return if (text.isNullOrBlank()) ask else "$ask\n\nText:\n${text.trim()}"
}

private val TEXT_FIELDS = listOf("name", "company", "phone", "email", "notes")

/**
 * The contact in Gemini's reply, ready to fill the form: only the contact's own fields, trimmed, blanks
 * left out, role and department matched to the website's lists (or left out), type Internal or External.
 * Null when it found nothing usable.
 */
fun parseContactReply(reply: String): JsonObject? {
    val start = reply.indexOf('{'); val end = reply.lastIndexOf('}')
    if (start < 0 || end <= start) return null
    val obj = runCatching { Json.parseToJsonElement(reply.substring(start, end + 1)).jsonObject }.getOrNull() ?: return null
    fun text(k: String) = (obj[k] as? JsonPrimitive)?.takeIf { it.isString }?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() }
    fun pick(k: String, from: List<String>) = text(k)?.let { v -> from.firstOrNull { it.equals(v, ignoreCase = true) } }
    val out = buildMap<String, JsonPrimitive> {
        TEXT_FIELDS.forEach { k -> text(k)?.let { put(k, JsonPrimitive(it)) } }
        pick("position", CONTACT_POSITIONS)?.let { put("position", JsonPrimitive(it)) }
        pick("department", CONTACT_DEPARTMENTS)?.let { put("department", JsonPrimitive(it)) }
        pick("type", listOf("Internal", "External"))?.let { put("type", JsonPrimitive(it)) }
    }
    return if (out.keys.any { it in TEXT_FIELDS }) JsonObject(out) else null
}
