package org.ananthan.notes.html

import org.jsoup.Jsoup
import org.jsoup.safety.Safelist

/** Turns a tab's HTML into a safe, styled page for the read-only viewer (no scripts, no handlers). */
object DisplayHtml {
    /** Never fetched: the app answers it with its own copy of the font (see `fontFor`). */
    const val FONT_URL = "https://www.ananthan.org/app/geist.ttf"

    private val safelist: Safelist = Safelist.relaxed()
        .addTags("span", "s", "strike", "del", "mark", "hr", "colgroup", "col", "figure", "figcaption", "font")
        .addAttributes(":all", "style", "class", "dir")
        .addAttributes("img", "width", "height", "alt", "src")
        .addAttributes("td", "colspan", "rowspan")
        .addAttributes("th", "colspan", "rowspan")
        .addAttributes("font", "color")
        .addProtocols("img", "src", "http", "https", "data")
        .addProtocols("a", "href", "http", "https", "mailto")
        .preserveRelativeLinks(true)

    fun clean(html: String): String = Jsoup.clean(html, "https://www.ananthan.org", safelist)

    fun page(html: String, dark: Boolean, textZoomPercent: Int = 100): String =
        """<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>${styles(dark, textZoomPercent)}</style></head><body>${clean(html)}</body></html>"""

    /** The reader's look, shared with the in-place editor so a note looks the same while editing. */
    fun styles(dark: Boolean, textZoomPercent: Int = 100): String {
        val fg = if (dark) "#E7EDE8" else "#17201A"
        val muted = if (dark) "#ABB6AE" else "#505B53"
        val link = if (dark) "#93CDA8" else "#2C5F43"
        val border = if (dark) "#364039" else "#D3DAD4"
        val head = if (dark) "#1F2721" else "#EFF3EF"
        val onLink = if (dark) "#0D2B1B" else "#FFFFFF"
        // Notes are written on white: in dark mode, drop near-black text and painted backgrounds so text stays readable.
        val darkFix = if (!dark) "" else """
[style*="background"] { background-color: transparent !important; }
[style*="color: rgb(0, 0, 0)"], [style*="color:#000"], [style*="color: #000"], [style*="color: black"],
[style*="color: rgb(31, 41, 55)"], [style*="color: rgb(17, 24, 39)"], [style*="color: rgb(55, 65, 81)"],
font[color="#000000"], font[color="black"] { color: inherit !important; }
mark { background: #5A4A1C !important; color: inherit !important; }"""
        return """
@font-face { font-family: Geist; src: url("$FONT_URL"); font-weight: 100 900; }
:root { color-scheme: ${if (dark) "dark" else "light"}; }
html { font-size: $textZoomPercent%; }
body { margin: 0; padding: 6px 20px 96px; background: transparent; color: $fg;
  font-family: Geist, system-ui, -apple-system, Roboto, sans-serif; font-size: 1rem; line-height: 1.6;
  overflow-wrap: anywhere; -webkit-text-size-adjust: none; }
h1, h2, h3 { font-weight: 600; letter-spacing: -0.015em; }
h1 { font-size: 1.5rem; line-height: 1.25; margin: 1em 0 0.4em; }
h2 { font-size: 1.25rem; line-height: 1.3; margin: 1em 0 0.35em; }
h3 { font-size: 1.1rem; margin: 0.9em 0 0.3em; }
body > :first-child { margin-top: 0.2em; }
p { margin: 0 0 0.7em; }
ul, ol { padding-left: 1.4em; margin: 0 0 0.8em; }
li { margin: 0.15em 0; }
a { color: $link; text-decoration: none; border-bottom: 1px solid ${link}55; }
img { max-width: 100%; height: auto; border-radius: 10px; }
blockquote { margin: 0.6em 0; padding: 0.1em 0 0.1em 1em; border-left: 1px solid $border; color: $muted; }
code { font-family: ui-monospace, monospace; font-size: 0.9em; background: $head; padding: 0.1em 0.35em; border-radius: 4px; }
pre { background: $head; padding: 12px; border-radius: 10px; overflow-x: auto; }
table { border-collapse: collapse; width: 100%; display: block; overflow-x: auto; margin: 0.6em 0 1em; }
th, td { border: 1px solid $border; padding: 6px 10px; vertical-align: top; min-width: 60px; }
th > :last-child, td > :last-child { margin-bottom: 0; }
th { background: $head; text-align: left; }
hr { border: 0; border-top: 1px solid $border; margin: 1.2em 0; }
.lex-checklist { padding-left: 0.2em; }
.lex-check { list-style: none; position: relative; padding-left: 1.7em; }
.lex-check::before { content: ""; position: absolute; left: 0; top: 0.28em; width: 1.05em; height: 1.05em; box-sizing: border-box;
  border: 1.5px solid $muted; border-radius: 5px; }
.lex-check-on { color: $muted; text-decoration: line-through; }
.lex-check-on::before { background: $link; border-color: $link; }
.lex-check-on::after { content: "✓"; position: absolute; left: 0.2em; top: 0.12em; font-size: 0.8em; color: $onLink; font-weight: 700; }
.lex-nested-item { list-style: none; }
.lex-quote { margin: 0.6em 0; padding: 0.1em 0 0.1em 1em; border-left: 1px solid $border; color: $muted; }
.lex-code-block { display: block; font-family: ui-monospace, monospace; font-size: 0.88em; background: $head; padding: 12px; border-radius: 10px; white-space: pre-wrap; }
.lex-inline-code { font-family: ui-monospace, monospace; font-size: 0.9em; background: $head; padding: 0.1em 0.35em; border-radius: 4px; }
.font-bold { font-weight: 700; } .italic { font-style: italic; } .underline { text-decoration: underline; }
.line-through { text-decoration: line-through; }$darkFix
"""
    }
}
