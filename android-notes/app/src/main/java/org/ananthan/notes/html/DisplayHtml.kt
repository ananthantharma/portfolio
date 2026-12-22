package org.ananthan.notes.html

import org.jsoup.Jsoup
import org.jsoup.safety.Safelist

/** Turns a tab's HTML into a safe, styled page for the read-only viewer (no scripts, no handlers). */
object DisplayHtml {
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

    fun page(html: String, dark: Boolean, textZoomPercent: Int = 100): String {
        val fg = if (dark) "#E6E6EE" else "#1C1B22"
        val muted = if (dark) "#A1A1B5" else "#6B6B7B"
        val link = if (dark) "#A5B4FC" else "#4F46E5"
        val border = if (dark) "#33333F" else "#E3E3EC"
        val head = if (dark) "#22222C" else "#F3F3F8"
        return """<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
:root { color-scheme: ${if (dark) "dark" else "light"}; }
html { font-size: $textZoomPercent%; }
body { margin: 0; padding: 4px 20px 96px; background: transparent; color: $fg;
  font-family: system-ui, -apple-system, Roboto, sans-serif; font-size: 1rem; line-height: 1.6;
  overflow-wrap: anywhere; -webkit-text-size-adjust: none; }
h1 { font-size: 1.6rem; line-height: 1.25; letter-spacing: -0.01em; margin: 0.9em 0 0.4em; }
h2 { font-size: 1.3rem; line-height: 1.3; margin: 0.9em 0 0.35em; }
h3 { font-size: 1.12rem; margin: 0.8em 0 0.3em; }
p { margin: 0 0 0.7em; }
ul, ol { padding-left: 1.4em; margin: 0 0 0.8em; }
li { margin: 0.15em 0; }
a { color: $link; text-decoration: none; border-bottom: 1px solid ${link}55; }
img { max-width: 100%; height: auto; border-radius: 10px; }
blockquote { margin: 0.6em 0; padding: 0.2em 0 0.2em 0.9em; border-left: 3px solid $link; color: $muted; }
code { font-family: ui-monospace, monospace; font-size: 0.9em; background: $head; padding: 0.1em 0.35em; border-radius: 4px; }
pre { background: $head; padding: 12px; border-radius: 10px; overflow-x: auto; }
table { border-collapse: collapse; width: 100%; display: block; overflow-x: auto; margin: 0.6em 0 1em; }
th, td { border: 1px solid $border; padding: 6px 10px; vertical-align: top; min-width: 60px; }
th { background: $head; text-align: left; }
hr { border: 0; border-top: 1px solid $border; margin: 1.2em 0; }
</style></head><body>${clean(html)}</body></html>"""
    }
}
