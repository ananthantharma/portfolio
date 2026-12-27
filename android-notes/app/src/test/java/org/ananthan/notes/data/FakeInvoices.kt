package org.ananthan.notes.data

import kotlinx.coroutines.CompletableDeferred
import org.ananthan.notes.api.ApiException
import org.ananthan.notes.api.DriveFile
import org.ananthan.notes.invoices.CategoryTotal
import org.ananthan.notes.invoices.InvoiceDrive
import org.ananthan.notes.invoices.InvoiceDto
import org.ananthan.notes.invoices.InvoiceFields
import org.ananthan.notes.invoices.InvoicePage
import org.ananthan.notes.invoices.InvoiceSummary
import org.ananthan.notes.invoices.InvoiceTotals
import org.ananthan.notes.invoices.InvoicesRemote
import org.ananthan.notes.invoices.YearTotal
import org.ananthan.notes.invoices.toBody
import java.io.IOException

/** In-memory invoices for tests: 45 made-up bills, 30 in 2026 and 15 in 2025, newest first. */
class FakeInvoices : InvoicesRemote {
    var offline = false
    var forbidden = false
    var scanReply = InvoiceFields(vendorName = "Riverside Hardware", amount = "48.60", tax = "6.32", date = "2026-12-20", category = "Housing")
    var scanFails: Exception? = null
    /** Set one to keep a request waiting until it completes. */
    var holdScan: CompletableDeferred<Unit>? = null
    var holdAdd: CompletableDeferred<Unit>? = null
    val pageCalls = mutableListOf<Triple<String?, String?, Int>>()
    val summaryCalls = mutableListOf<String?>()
    val scans = mutableListOf<ByteArray>()
    val added = mutableListOf<Triple<InvoiceFields, ByteArray?, DriveFile?>>()
    var thumbCalls = 0
    val invoices = MutableList(45) { i ->
        val year = if (i < 30) 2026 else 2025
        InvoiceDto("i$i", vendorName = if (i == 3) "Maple Hydro" else "Vendor $i", amount = 10.0 + i, tax = 1.0, category = "Utilities",
            status = if (i % 3 == 0) "Pending" else "Paid", date = "%d-%02d-01T00:00:00.000Z".format(year, 12 - i % 12),
            hasThumb = i % 2 == 0, hasPicture = true, updatedAt = "2026-12-01T00:00:00.000Z")
    }
    private var n = 100

    private fun gate() {
        if (offline) throw IOException("offline")
        if (forbidden) throw ApiException(403, "You do not have access to this feature.")
    }
    private fun yearOf(i: InvoiceDto) = i.date?.take(4)

    override suspend fun invoices(year: String?, query: String?, offset: Int, limit: Int): InvoicePage {
        gate(); pageCalls += Triple(year, query, offset)
        val all = invoices.filter { (year == null || yearOf(it) == year) && (query.isNullOrBlank() || it.vendorName.orEmpty().contains(query, ignoreCase = true)) }
        val slice = all.drop(offset).take(limit)
        return InvoicePage(slice, all.size, if (offset + slice.size < all.size) offset + slice.size else null)
    }

    override suspend fun invoiceSummary(year: String?): InvoiceSummary {
        gate(); summaryCalls += year
        val chosen = invoices.filter { year == null || yearOf(it) == year }
        return InvoiceSummary(
            years = invoices.groupBy { yearOf(it)!! }.map { (y, l) -> YearTotal(y, l.size, l.sumOf { it.amount ?: 0.0 }, l.sumOf { it.tax ?: 0.0 }) },
            total = InvoiceTotals(chosen.size, chosen.sumOf { it.amount ?: 0.0 }, chosen.sumOf { it.tax ?: 0.0 }),
            categories = listOf(CategoryTotal("Utilities", chosen.size, chosen.sumOf { it.amount ?: 0.0 })),
            statuses = chosen.groupingBy { it.status }.eachCount(),
        )
    }

    override suspend fun scanInvoice(jpeg: ByteArray): InvoiceFields { gate(); scans += jpeg; holdScan?.await(); scanFails?.let { throw it }; return scanReply }

    override suspend fun addInvoice(fields: InvoiceFields, thumbJpeg: ByteArray?, drive: DriveFile?): InvoiceDto {
        gate(); fields.toBody(thumbJpeg, drive) // what the phone would send must build
        holdAdd?.await()
        added += Triple(fields, thumbJpeg, drive)
        val inv = InvoiceDto("n${n++}", vendorName = fields.vendorName, amount = fields.amount.toDoubleOrNull(), date = fields.date.ifBlank { null }?.let { "${it}T00:00:00.000Z" },
            status = fields.status, hasThumb = thumbJpeg != null, hasPicture = drive != null, drive = drive?.let { InvoiceDrive(it.id, it.name, it.mimeType, it.webViewLink) })
        invoices.add(0, inv); return inv
    }

    override suspend fun editInvoice(id: String, fields: InvoiceFields): InvoiceDto {
        gate()
        val at = invoices.indexOfFirst { it.id == id }.takeIf { it >= 0 } ?: throw ApiException(404, "Invoice not found.")
        val inv = invoices[at].copy(vendorName = fields.vendorName, amount = fields.amount.toDoubleOrNull(), status = fields.status, updatedAt = "2026-12-25T00:00:00.000Z")
        invoices[at] = inv; return inv
    }

    override suspend fun deleteInvoice(id: String) { gate(); if (!invoices.removeIf { it.id == id }) throw ApiException(404, "Invoice not found.") }

    override suspend fun invoiceThumb(id: String, version: String): ByteArray? { gate(); thumbCalls++; return byteArrayOf(1, id.length.toByte()) }

    override suspend fun invoicePicture(id: String): ByteArray? { gate(); return byteArrayOf(7, 7, 7) }
}
