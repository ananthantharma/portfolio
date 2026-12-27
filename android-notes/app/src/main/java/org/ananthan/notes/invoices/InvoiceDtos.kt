package org.ananthan.notes.invoices

import java.math.BigDecimal
import java.math.RoundingMode
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.put
import org.ananthan.notes.api.DriveFile

/** An invoice as the website lists it: never its pictures, only whether it has a preview and a picture. */
@Serializable
data class InvoiceDto(
    @SerialName("_id") val id: String,
    val vendorName: String? = null,
    val vendorAddress: String? = null,
    val date: String? = null,
    val dueDate: String? = null,
    val amount: Double? = null,
    val tax: Double? = null,
    val currency: String? = "CAD",
    val description: String? = null,
    val gstNumber: String? = null,
    val category: String? = null,
    val status: String = "Pending",
    val drive: InvoiceDrive? = null,
    val hasThumb: Boolean = false,
    val hasPicture: Boolean = false,
    val createdAt: String = "",
    val updatedAt: String = "",
) {
    /** The day it's filed under: its date, or when it was added. */
    val day: String get() = (date ?: createdAt).take(10)
}

@Serializable
data class InvoiceDrive(val id: String, val name: String? = null, val mimeType: String? = null, val webViewLink: String? = null)

@Serializable
data class InvoicePage(val data: List<InvoiceDto> = emptyList(), val total: Int = 0, val next: Int? = null)

@Serializable data class YearTotal(val year: String, val count: Int = 0, val amount: Double = 0.0, val tax: Double = 0.0)
@Serializable data class InvoiceTotals(val count: Int = 0, val amount: Double = 0.0, val tax: Double = 0.0)
@Serializable data class CategoryTotal(val category: String, val count: Int = 0, val amount: Double = 0.0)

@Serializable
data class InvoiceSummary(
    val years: List<YearTotal> = emptyList(),
    val total: InvoiceTotals = InvoiceTotals(),
    val categories: List<CategoryTotal> = emptyList(),
    val statuses: Map<String, Int> = emptyMap(),
)

val INVOICE_CATEGORIES = listOf("Utilities", "Groceries", "Dining", "Entertainment", "Transportation", "Housing", "Insurance", "Medical", "Business", "Other")
val INVOICE_STATUSES = listOf("Pending", "Paid", "Overdue")

/** The editable fields, as the form holds them. Numbers stay text; the website checks them. */
data class InvoiceFields(
    val vendorName: String = "",
    val amount: String = "",
    val tax: String = "",
    val date: String = "",
    val dueDate: String = "",
    val category: String = "",
    val status: String = "Pending",
    val description: String = "",
    val currency: String = "CAD",
    val gstNumber: String = "",
    val vendorAddress: String = "",
) : java.io.Serializable // so a form half filled in survives the phone clearing the app from memory

/** An amount for the form: to the cent, and without ".00" when it is a whole number. */
private fun Double?.text() = this?.takeIf { it.isFinite() }?.let { BigDecimal.valueOf(it).setScale(2, RoundingMode.HALF_UP).toPlainString().removeSuffix(".00") }.orEmpty()

fun InvoiceDto.fields() = InvoiceFields(
    vendorName = vendorName.orEmpty(), amount = amount.text(), tax = tax.text(), date = date?.take(10).orEmpty(), dueDate = dueDate?.take(10).orEmpty(),
    category = category.orEmpty(), status = status, description = description.orEmpty(), currency = currency ?: "CAD",
    gstNumber = gstNumber.orEmpty(), vendorAddress = vendorAddress.orEmpty(),
)

/** What Gemini read, which may have numbers as text, nulls, or dates with times. */
fun fieldsFromScan(o: JsonObject): InvoiceFields {
    fun s(k: String) = (o[k] as? JsonPrimitive)?.contentOrNull?.trim().orEmpty().let { if (it == "null") "" else it }
    fun day(k: String) = s(k).take(10).takeIf { Regex("""\d{4}-\d{2}-\d{2}""").matches(it) }.orEmpty()
    return InvoiceFields(
        vendorName = s("vendorName"), amount = s("amount"), tax = s("tax"), date = day("date"), dueDate = day("dueDate"),
        category = s("category"), description = s("description"), currency = s("currency").uppercase().ifBlank { "CAD" },
        gstNumber = s("gstNumber"), vendorAddress = s("vendorAddress"),
    )
}

/** The JSON the website saves: blanks as null, the preview as a data URL, and the Drive file the picture went to. */
fun InvoiceFields.toBody(thumbJpeg: ByteArray? = null, drive: DriveFile? = null, withPictures: Boolean = true): JsonObject = buildJsonObject {
    fun opt(k: String, v: String) = if (v.isBlank()) put(k, JsonNull) else put(k, v.trim())
    opt("vendorName", vendorName); opt("amount", amount.replace(",", "")); opt("tax", tax.replace(",", ""))
    opt("date", date); opt("dueDate", dueDate); opt("category", category); put("status", status)
    opt("description", description); put("currency", currency.ifBlank { "CAD" }.uppercase()); opt("gstNumber", gstNumber); opt("vendorAddress", vendorAddress)
    if (withPictures) {
        if (thumbJpeg != null) put("thumb", "data:image/jpeg;base64," + java.util.Base64.getEncoder().encodeToString(thumbJpeg)) else put("thumb", JsonNull)
        if (drive != null) put("drive", buildJsonObject {
            put("id", drive.id); put("name", drive.name); drive.mimeType?.let { put("mimeType", it) }; drive.webViewLink?.let { put("webViewLink", it) }
        }) else put("drive", JsonNull)
    }
}


/** Invoices on the website. */
interface InvoicesRemote {
    suspend fun invoices(year: String?, query: String?, offset: Int, limit: Int): InvoicePage
    suspend fun invoiceSummary(year: String?): InvoiceSummary
    /** Gemini (through the website) reads a picture of a bill. Nothing is saved. */
    suspend fun scanInvoice(jpeg: ByteArray): InvoiceFields
    suspend fun addInvoice(fields: InvoiceFields, thumbJpeg: ByteArray?, drive: DriveFile?): InvoiceDto
    suspend fun editInvoice(id: String, fields: InvoiceFields): InvoiceDto
    suspend fun deleteInvoice(id: String)
    /** The small preview, or null when it has none. */
    suspend fun invoiceThumb(id: String, version: String): ByteArray?
    /** The whole picture (from Google Drive, through the website), or null. */
    suspend fun invoicePicture(id: String): ByteArray?
}
