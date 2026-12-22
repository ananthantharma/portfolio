package org.ananthan.notes.html

import org.jsoup.Jsoup
import org.jsoup.nodes.Document
import org.jsoup.nodes.Element

/**
 * The in-place editor for tabs the simple editor can't handle (tables, colours, pictures,
 * drawings, checklists). The note's own HTML is edited directly, so everything not touched
 * is saved back as it was; the website rebuilds its editor from that HTML.
 */
object RichEditHtml {
    private val dangerous = "script, style, iframe, object, embed, frame, frameset, link, meta, base, form, input, button, textarea, select"

    private fun parse(html: String): Element {
        val doc = Jsoup.parseBodyFragment(html)
        doc.outputSettings(Document.OutputSettings().prettyPrint(false))
        return doc.body()
    }

    /** The note made safe to load: no scripts, handlers or script links. Nothing else changes. */
    fun forEditing(html: String): String {
        val body = parse(html)
        body.select(dangerous).remove()
        for (el in body.getAllElements()) {
            el.attributes().asList().map { it.key }.filter { it.lowercase().startsWith("on") }.forEach(el::removeAttr)
            for (attr in listOf("href", "src", "action", "formaction", "xlink:href")) {
                if (el.attr(attr).trim().lowercase().replace(Regex("\\s"), "").startsWith("javascript:")) el.removeAttr(attr)
            }
        }
        return body.html()
    }

    /** What the editor hands back, tidied: its own markers removed and stray line blocks made paragraphs. */
    fun forSaving(edited: String): String {
        val body = parse(edited)
        body.select(dangerous).remove()
        body.select("[contenteditable]").removeAttr("contenteditable")
        body.children().filter { it.tagName() == "div" && it.attributesSize() == 0 }.forEach { it.tagName("p") }
        val empty = body.text().isBlank() && body.select("img, table, hr, li, iframe").isEmpty()
        return if (empty) "" else body.html()
    }

    fun page(html: String, dark: Boolean, script: String): String {
        val caret = if (dark) "#F0A48F" else "#B4533D"
        return """<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>${DisplayHtml.styles(dark)}
#note { outline: none; min-height: 70vh; caret-color: $caret; padding-bottom: 40vh; }
#note img { pointer-events: none; }
</style></head><body><div id="note" contenteditable="true">${forEditing(html)}</div>
<script>$script</script></body></html>"""
    }
}
