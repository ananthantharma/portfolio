package org.ananthan.notes.invoices

import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.KSerializer
import kotlinx.serialization.json.Json
import org.ananthan.notes.api.DriveFile
import org.ananthan.notes.api.DriveFolder
import org.ananthan.notes.api.FilesRemote
import java.io.File
import java.security.MessageDigest

/**
 * Invoices from the website, a page at a time. The first page of all invoices and the all-time totals are kept
 * on the phone so the screen opens at once; previews are kept on the phone too, so each loads only once.
 */
class InvoicesRepository(
    private val dir: File,
    private val remote: InvoicesRemote,
    private val drive: FilesRemote,
    private val io: CoroutineDispatcher = Dispatchers.IO,
    private val pieceSize: Int = 2 * 1024 * 1024,
) {
    private val json = Json { ignoreUnknownKeys = true }
    private val firstFile get() = File(dir, "first-page.json")
    private val summaryFile get() = File(dir, "summary.json")
    private val thumbs get() = File(dir, "thumbs")

    fun cachedFirst(): InvoicePage? = read(firstFile, InvoicePage.serializer())
    fun cachedSummary(): InvoiceSummary? = read(summaryFile, InvoiceSummary.serializer())

    suspend fun page(year: String?, query: String?, offset: Int, limit: Int = PAGE): InvoicePage =
        remote.invoices(year, query?.trim()?.ifBlank { null }, offset, limit).also {
            if (year == null && query.isNullOrBlank() && offset == 0) write(firstFile, InvoicePage.serializer(), it)
        }

    suspend fun summary(year: String?): InvoiceSummary =
        remote.invoiceSummary(year).also { if (year == null) write(summaryFile, InvoiceSummary.serializer(), it) }

    suspend fun scan(jpeg: ByteArray): InvoiceFields = remote.scanInvoice(jpeg)

    /** Sends the original picture to Google Drive ("Portfolio Invoices") in pieces, like the website. */
    suspend fun uploadPicture(bytes: ByteArray, name: String, mime: String, onProgress: (Float) -> Unit = {}): DriveFile {
        val url = drive.startDriveUpload(name, mime, bytes.size.toLong(), DriveFolder.Invoices)
        var from = 0
        while (true) {
            val end = minOf(bytes.size, from + pieceSize)
            val done = drive.sendDrivePiece(url, bytes.copyOfRange(from, end), from.toLong(), bytes.size.toLong())
            onProgress(end.toFloat() / bytes.size.coerceAtLeast(1))
            if (done != null) return done
            if (end >= bytes.size) throw java.io.IOException("Google Drive did not finish the upload")
            from = end
        }
    }

    suspend fun add(fields: InvoiceFields, thumbJpeg: ByteArray?, drive: DriveFile?) = remote.addInvoice(fields, thumbJpeg, drive)
    suspend fun edit(id: String, fields: InvoiceFields) = remote.editInvoice(id, fields)
    suspend fun delete(id: String) = remote.deleteInvoice(id)
    suspend fun picture(id: String): ByteArray? = remote.invoicePicture(id)

    /** The invoice's preview: from the phone when it was loaded before (for this version of the invoice), else from the website. */
    suspend fun thumb(inv: InvoiceDto): ByteArray? {
        if (!inv.hasThumb) return null
        val file = File(thumbs, inv.id.replace(Regex("[^A-Za-z0-9_-]"), "_") + "-" + hash(inv.updatedAt) + ".jpg")
        withContext(io) { if (file.exists()) return@withContext file.readBytes() else null }?.let { return it }
        val bytes = remote.invoiceThumb(inv.id, inv.updatedAt) ?: return null
        withContext(io) {
            runCatching {
                thumbs.mkdirs()
                thumbs.listFiles { f -> f.name.startsWith(file.name.substringBeforeLast('-') + "-") }?.forEach { it.delete() }
                file.writeBytes(bytes)
            }
        }
        return bytes
    }

    private fun hash(s: String) = MessageDigest.getInstance("SHA-1").digest(s.toByteArray()).take(6).joinToString("") { "%02x".format(it) }

    private fun <T> read(file: File, s: KSerializer<T>): T? =
        runCatching { if (file.exists()) json.decodeFromString(s, file.readText()) else null }.getOrNull()

    private fun <T> write(file: File, s: KSerializer<T>, value: T) {
        runCatching { dir.mkdirs(); val tmp = File(dir, file.name + ".tmp"); tmp.writeText(json.encodeToString(s, value)); tmp.renameTo(file) }
    }

    companion object { const val PAGE = 30 }
}
