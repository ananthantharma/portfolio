package org.ananthan.notes.records

import android.graphics.BitmapFactory
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.util.concurrent.ConcurrentHashMap

/**
 * Site icons for bookmarks, from the same icon service the website uses, kept on the phone so each
 * site's icon is fetched once. A site with no icon is remembered for a day, so it isn't asked again.
 */
class WebIcons(private val dir: File, private val http: OkHttpClient) {
    private val memory = ConcurrentHashMap<String, ImageBitmap>()

    suspend fun icon(url: String): ImageBitmap? {
        val host = url.toHttpUrlOrNull()?.host ?: return null
        memory[host]?.let { return it }
        return withContext(Dispatchers.IO) {
            val file = File(dir, host.replace(Regex("[^A-Za-z0-9.-]"), "_") + ".png")
            val missing = File(dir, file.name + ".none")
            if (missing.exists() && System.currentTimeMillis() - missing.lastModified() < 24 * 3600_000L) return@withContext null
            if (!file.exists()) runCatching {
                val req = Request.Builder().url("https://www.google.com/s2/favicons?domain=$host&sz=64").build()
                http.newCall(req).execute().use { res ->
                    if (!res.isSuccessful) { dir.mkdirs(); missing.writeText(""); return@withContext null }
                    dir.mkdirs(); file.writeBytes(res.body.bytes())
                }
            }
            runCatching { BitmapFactory.decodeFile(file.path)?.asImageBitmap() }.getOrNull()?.also { memory[host] = it }
        }
    }
}
