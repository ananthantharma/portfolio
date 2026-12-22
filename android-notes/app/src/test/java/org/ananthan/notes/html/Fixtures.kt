package org.ananthan.notes.html

import org.jsoup.Jsoup
import org.jsoup.nodes.Element
import org.jsoup.nodes.Node
import org.jsoup.nodes.TextNode

/** Reads an HTML sample produced by the website's editor (test/resources/lexical). */
fun fixture(name: String): String =
    requireNotNull(Fixtures::class.java.classLoader!!.getResource("lexical/$name.html")) { "no fixture $name" }
        .readText().trim()

private object Fixtures

/**
 * What a reader sees, independent of markup details: one line per block
 * ("p", "h2", "ul>li", ...) with its text runs and their formats.
 */
fun structure(html: String): List<String> {
    val out = mutableListOf<String>()
    fun runs(node: Node, fmt: Set<String>, acc: MutableList<Pair<Set<String>, String>>) {
        when (node) {
            is TextNode -> if (node.text().isNotEmpty()) acc += fmt to node.text()
            is Element -> {
                val f = fmt.toMutableSet()
                when (node.tagName()) {
                    "b", "strong" -> f += "bold"
                    "i", "em" -> f += "italic"
                    "u" -> f += "underline"
                    "s", "strike", "del" -> f += "strike"
                    "a" -> f += "link=" + node.attr("href")
                }
                val style = node.attr("style").lowercase()
                if ("font-weight: bold" in style || "font-weight: 700" in style) f += "bold"
                if ("font-style: italic" in style) f += "italic"
                if ("underline" in style) f += "underline"
                if ("line-through" in style) f += "strike"
                node.childNodes().forEach { runs(it, f, acc) }
            }
        }
    }
    fun block(el: Element, prefix: String) {
        val acc = mutableListOf<Pair<Set<String>, String>>()
        el.childNodes().filterNot { it is Element && it.tagName() in setOf("ul", "ol") }.forEach { runs(it, emptySet(), acc) }
        val merged = mutableListOf<Pair<Set<String>, String>>()
        acc.forEach { (f, t) -> if (merged.isNotEmpty() && merged.last().first == f) merged[merged.lastIndex] = f to merged.last().second + t else merged += f to t }
        out += prefix + el.tagName() + ": " + merged.joinToString(" | ") { (f, t) -> (if (f.isEmpty()) "" else f.sorted().joinToString(",") + ":") + t }
    }
    fun walk(el: Element, prefix: String) {
        for (c in el.children()) when (c.tagName()) {
            "p", "h1", "h2", "h3", "h4", "h5", "h6" -> block(c, prefix)
            "ul", "ol" -> c.children().forEach { li -> block(li, "$prefix${c.tagName()}>"); li.children().filter { it.tagName() in setOf("ul", "ol") }.forEach { walk(Element("div").appendChild(it.clone()) as Element, "$prefix${c.tagName()}>") } }
            else -> walk(c, prefix)
        }
    }
    walk(Jsoup.parseBodyFragment(html).body(), "")
    return out
}
