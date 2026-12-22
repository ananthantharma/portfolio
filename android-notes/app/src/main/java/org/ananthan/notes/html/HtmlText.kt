package org.ananthan.notes.html

import org.jsoup.Jsoup
import org.jsoup.nodes.Element
import org.jsoup.nodes.Node
import org.jsoup.nodes.TextNode

/** Plain text of a note, one line per paragraph, heading or list item; for search and sharing. */
object HtmlText {
    private val blocks = setOf(
        "p", "div", "h1", "h2", "h3", "h4", "h5", "h6", "li", "blockquote", "pre", "tr", "br", "hr", "table",
    )

    fun plain(html: String): String {
        if (html.isBlank()) return ""
        val sb = StringBuilder()
        fun walk(node: Node) {
            when (node) {
                is TextNode -> sb.append(node.wholeText)
                is Element -> {
                    val block = node.tagName() in blocks
                    if (block) sb.append('\n')
                    node.childNodes().forEach(::walk)
                    if (block) sb.append('\n')
                    if (node.tagName() == "td" || node.tagName() == "th") sb.append(' ')
                }
            }
        }
        Jsoup.parseBodyFragment(html).body().childNodes().forEach(::walk)
        return sb.lines().map { it.replace(Regex("\\s+"), " ").trim() }.filter { it.isNotEmpty() }.joinToString("\n")
    }
}
