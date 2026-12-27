package org.ananthan.notes.ui.editor

import android.annotation.SuppressLint
import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.viewinterop.AndroidView
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.Json
import org.ananthan.notes.html.RichEditHtml

/** What the cursor is in, reported by the editor script, for the toolbar. */
@Serializable
data class RichSelection(
    val bold: Boolean = false, val italic: Boolean = false, val underline: Boolean = false, val strike: Boolean = false,
    val heading: String = "", val list: String = "", val link: Boolean = false,
)

@Serializable
private data class LinkInfo(val url: String = "", val text: String = "", val selected: Boolean = false)

private val json = Json { ignoreUnknownKeys = true }
private val StrSer = kotlinx.serialization.serializer<String>()

/** Drives the in-place editor page; every call goes through the page's own `editor` object. */
class RichEditorControl {
    internal var web: WebView? = null
    var selection by mutableStateOf(RichSelection())
        internal set

    private fun run(js: String) { web?.evaluateJavascript(js, null) }
    private fun str(s: String) = json.encodeToString(StrSer, s)

    fun bold() = run("editor.bold()")
    fun italic() = run("editor.italic()")
    fun underline() = run("editor.underline()")
    fun strike() = run("editor.strike()")
    fun heading(h: String) = run("editor.heading(${str(h)})")
    fun bullets() = run("editor.bullets()")
    fun numbers() = run("editor.numbers()")
    fun link(url: String, text: String) = run("editor.link(${str(url)}, ${str(text)})")
    fun unlink() = run("editor.unlink()")

    /** The link under the cursor (or the selected words), for the link dialog. */
    fun linkInfo(done: (url: String, text: String, selected: Boolean) -> Unit) {
        val w = web ?: return
        w.evaluateJavascript("editor.linkInfo()") { raw ->
            val info = runCatching { json.decodeFromString(LinkInfo.serializer(), json.decodeFromString(StrSer, raw)) }.getOrDefault(LinkInfo())
            done(info.url, info.text, info.selected)
        }
    }

    /** The latest text, then [done] — used before leaving so the last few keystrokes are kept. */
    fun latest(done: (String?) -> Unit) {
        val w = web ?: return done(null)
        w.evaluateJavascript("editor.html()") { raw -> done(runCatching { json.decodeFromString(StrSer, raw) }.getOrNull()) }
    }
}

/**
 * The note as a web page with the text editable. Scripts and handlers in the note are removed
 * before it loads; only the app's own editor script runs, and links don't open while editing.
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun RichEditor(html: String, dark: Boolean, control: RichEditorControl, onReady: (String) -> Unit, onChanged: (String) -> Unit, modifier: Modifier = Modifier, zoom: Int = 100) {
    val ctx = LocalContext.current
    val ready by rememberUpdatedState(onReady)
    val changed by rememberUpdatedState(onChanged)
    val script = remember { ctx.assets.open("rich-editor.js").bufferedReader().use { it.readText() } }
    val page = remember(html, dark) { RichEditHtml.page(html, dark, script) }
    AndroidView(
        modifier = modifier.fillMaxWidth(),
        factory = { c ->
            WebView(c).apply {
                setBackgroundColor(android.graphics.Color.TRANSPARENT)
                settings.javaScriptEnabled = true
                settings.allowFileAccess = false
                settings.allowContentAccess = false
                settings.domStorageEnabled = false
                settings.textZoom = zoom
                settings.javaScriptCanOpenWindowsAutomatically = false
                settings.setSupportMultipleWindows(false)
                webViewClient = object : WebViewClient() {
                    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) = org.ananthan.notes.ui.page.fontFor(c, request.url.toString())
                    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true
                }
                val main = Handler(Looper.getMainLooper())
                addJavascriptInterface(object {
                    @JavascriptInterface fun ready(h: String) { main.post { ready(h) } }
                    @JavascriptInterface fun changed(h: String) { main.post { changed(h) } }
                    @JavascriptInterface fun selection(s: String) {
                        main.post { control.selection = runCatching { json.decodeFromString(RichSelection.serializer(), s) }.getOrDefault(RichSelection()) }
                    }
                }, "NotesEditor")
                control.web = this
                loadDataWithBaseURL("https://www.ananthan.org/", page, "text/html", "utf-8", null)
                requestFocus()
            }
        },
        onRelease = { w -> if (control.web === w) control.web = null; w.destroy() },
    )
}
