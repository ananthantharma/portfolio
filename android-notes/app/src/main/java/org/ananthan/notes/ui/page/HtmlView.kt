package org.ananthan.notes.ui.page

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.webkit.CookieManager
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import org.ananthan.notes.BuildConfig
import org.ananthan.notes.R
import org.ananthan.notes.html.DisplayHtml

/** The id of a notes page a link points at (`/notes?pageId=…` on the website), or null. */
fun notesLinkTarget(url: String): String? {
    val uri = runCatching { Uri.parse(url) }.getOrNull() ?: return null
    val host = uri.host ?: return null
    if (host != "www.ananthan.org" && host != "ananthan.org") return null
    if (uri.path?.trimEnd('/') != "/notes") return null
    return uri.getQueryParameter("pageId")?.takeIf { it.isNotBlank() }
}

/** Lets pictures stored on the website load in the reader (the reader runs no scripts). */
fun shareSessionWithReader(cookie: String?) {
    if (cookie.isNullOrBlank()) return
    val cm = CookieManager.getInstance()
    cookie.split(';').map { it.trim() }.filter { '=' in it }.forEach { pair ->
        cm.setCookie(BuildConfig.BASE_URL, "$pair; Path=/; Secure; HttpOnly")
    }
}

/** Notes are set in the app's own font: hands the page the copy that ships with the app. */
@SuppressLint("ResourceType") // Lint expects a raw resource; a font is a file in the app just the same
fun fontFor(ctx: Context, url: String): WebResourceResponse? {
    if (url != DisplayHtml.FONT_URL) return null
    // The page asks for it as if from the website, so the answer says that it may use it
    return WebResourceResponse("font/ttf", null, 200, "OK", mapOf("Access-Control-Allow-Origin" to "*", "Cache-Control" to "max-age=31536000"), ctx.resources.openRawResource(R.font.geist))
}

/**
 * Read-only view of a tab: cleaned HTML, no scripts, no file access.
 * Links to other notes open in the app; other links open in the browser.
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun HtmlView(html: String, dark: Boolean, textZoom: Int, onOpenPage: (String) -> Unit, modifier: Modifier = Modifier) {
    val doc = remember(html, dark) { DisplayHtml.page(html, dark) }
    AndroidView(
        modifier = modifier,
        factory = { ctx ->
            WebView(ctx).apply {
                setBackgroundColor(android.graphics.Color.TRANSPARENT)
                settings.javaScriptEnabled = false
                settings.allowFileAccess = false
                settings.allowContentAccess = false
                settings.builtInZoomControls = true
                settings.displayZoomControls = false
                isVerticalScrollBarEnabled = true
                webViewClient = object : WebViewClient() {
                    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) = fontFor(ctx, request.url.toString())
                    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                        val url = request.url.toString()
                        notesLinkTarget(url)?.let { onOpenPage(it); return true }
                        when (request.url.scheme) {
                            "http", "https" -> runCatching { CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(ctx, request.url) }
                            "mailto" -> runCatching { ctx.startActivity(Intent(Intent.ACTION_SENDTO, request.url)) }
                        }
                        return true
                    }
                }
            }
        },
        update = { web ->
            web.settings.textZoom = textZoom
            if (web.tag != doc) {
                web.tag = doc
                web.loadDataWithBaseURL(BuildConfig.BASE_URL, doc, "text/html", "utf-8", null)
            }
        },
    )
}
