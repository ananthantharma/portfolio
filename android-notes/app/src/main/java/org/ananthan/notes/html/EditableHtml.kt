package org.ananthan.notes.html

import org.jsoup.Jsoup
import org.jsoup.nodes.Element

/**
 * Decides whether the phone may edit a tab. The phone editor only round-trips simple text,
 * so anything richer (tables, pictures, drawings, colours, quotes, code) stays read-only:
 * saving it from the phone could damage the note. When unsure, the answer is no.
 */
object EditableHtml {
    private val tags = setOf(
        "p", "br", "span", "b", "strong", "i", "em", "u", "s", "strike",
        "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "a",
    )
    private val ignoredAttributes = setOf("class", "dir", "value")
    private val allowedStyles = mapOf(
        "white-space" to setOf("pre-wrap"),
        "font-weight" to setOf("bold", "700"),
        "font-style" to setOf("italic"),
        "text-decoration" to setOf("underline", "line-through"),
    )
    private val safeLink = Regex("^(https?:|mailto:)", RegexOption.IGNORE_CASE)

    fun isPhoneEditable(html: String): Boolean {
        if (html.isBlank()) return true
        val body = Jsoup.parseBodyFragment(html).body()
        return body.getAllElements().drop(1).all(::allowed)
    }

    /** HTML the phone sends to the website: the editor's own link `target` is dropped so links match the website's. */
    fun forSaving(editorHtml: String): String =
        editorHtml.replace(Regex("""\s+target="[^"]*""""), "")

    private fun allowed(el: Element): Boolean {
        if (el.tagName() !in tags) return false
        return el.attributes().all { attr ->
            when {
                attr.key in ignoredAttributes -> true
                attr.key == "style" -> styleAllowed(attr.value)
                attr.key == "href" && el.tagName() == "a" -> safeLink.containsMatchIn(attr.value.trim())
                else -> false
            }
        }
    }

    private fun styleAllowed(style: String): Boolean =
        style.split(';').map { it.trim() }.filter { it.isNotEmpty() }.all { decl ->
            val name = decl.substringBefore(':').trim().lowercase()
            val value = decl.substringAfter(':', "").trim().lowercase()
            allowedStyles[name]?.contains(value) == true
        }
}
