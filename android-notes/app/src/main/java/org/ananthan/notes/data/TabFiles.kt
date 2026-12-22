package org.ananthan.notes.data

import java.io.File
import java.security.MessageDigest

/** Tab HTML on disk, one file per tab (pages with pasted pictures can be megabytes). */
class TabFiles(val root: File) {
    private fun safe(part: String): String =
        if (part.matches(Regex("^[A-Za-z0-9_-]{1,64}$"))) part
        else "h" + MessageDigest.getInstance("SHA-256").digest(part.toByteArray()).joinToString("") { "%02x".format(it) }.take(40)

    private fun dir(pageId: String) = File(root, safe(pageId))
    private fun file(pageId: String, key: String) = File(dir(pageId), safe(key) + ".html")

    fun write(pageId: String, key: String, html: String) {
        val f = file(pageId, key)
        f.parentFile!!.mkdirs()
        val tmp = File(f.parentFile, f.name + ".tmp")
        tmp.writeText(html)
        if (!tmp.renameTo(f)) { f.delete(); tmp.renameTo(f) }
    }

    fun read(pageId: String, key: String): String? = file(pageId, key).takeIf { it.isFile }?.readText()

    fun delete(pageId: String, key: String) { file(pageId, key).delete() }

    fun deletePage(pageId: String) { dir(pageId).deleteRecursively() }

    fun movePage(fromId: String, toId: String) {
        val to = dir(toId)
        to.deleteRecursively()
        dir(fromId).renameTo(to)
    }

    fun clear() { root.deleteRecursively(); root.mkdirs() }
}
