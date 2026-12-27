package org.ananthan.notes.ui.invoices

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.ananthan.notes.api.ApiException
import org.ananthan.notes.api.AuthExpiredException
import org.ananthan.notes.api.DriveFile
import org.ananthan.notes.api.DriveNotConnectedException
import org.ananthan.notes.invoices.InvoiceDto
import org.ananthan.notes.invoices.InvoiceFields
import org.ananthan.notes.invoices.InvoicePage
import org.ananthan.notes.invoices.InvoiceSummary
import org.ananthan.notes.invoices.InvoicesRepository
import java.io.IOException
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter

sealed interface Upload {
    data object None : Upload
    data class Sending(val fraction: Float) : Upload
    data class Done(val file: DriveFile) : Upload
    data class Failed(val message: String) : Upload
}

/** An invoice being added: what Gemini read (or what was typed), and where the picture is on its way to Google Drive. */
data class InvoiceDraft(
    val fields: InvoiceFields = InvoiceFields(),
    val picture: ByteArray? = null,
    val reading: Boolean = false,
    val readError: String? = null,
    val upload: Upload = Upload.None,
    val saving: Boolean = false,
    val error: String? = null,
    /** Tells it from the one before, so what still arrives for an invoice that was put away isn't written into the next. */
    val id: Int = 0,
)

data class InvoicesUi(
    val year: String? = null,
    val query: String = "",
    val items: List<InvoiceDto> = emptyList(),
    val total: Int = 0,
    val next: Int? = null,
    val summary: InvoiceSummary? = null,
    val loading: Boolean = true,
    val loadingMore: Boolean = false,
    val error: String? = null,
    val message: String? = null,
    val draft: InvoiceDraft? = null,
)

/**
 * Invoices on the phone. Opens on the list kept from last time, then the fresh one. Lists and totals load a page
 * at a time and are kept per year and search while the screen is open, so going back to one loads nothing.
 * A picture is read by Gemini while the original goes to Google Drive; saving waits for the upload.
 */
class InvoicesViewModel(private val repo: InvoicesRepository, private val clock: () -> LocalDateTime = LocalDateTime::now) : ViewModel() {
    private val pages = mutableMapOf<String, InvoicePage>()
    private val summaries = mutableMapOf<String?, InvoiceSummary>()
    private val _state = MutableStateFlow(InvoicesUi())
    val state: StateFlow<InvoicesUi> = _state

    private var listJob: Job? = null
    private var searchJob: Job? = null
    private var readJob: Job? = null
    private var upload: Deferred<DriveFile?>? = null
    private var original: Triple<ByteArray, String, String>? = null // bytes, mime, Drive name
    private var thumbJpeg: ByteArray? = null
    private var typed = InvoiceFields()
    private var drafts = 0

    private val key get() = "${_state.value.year}|${_state.value.query.trim()}"

    init {
        val first = repo.cachedFirst()
        val summary = repo.cachedSummary()
        if (first != null) _state.update { it.copy(items = first.data, total = first.total, next = first.next, summary = summary, loading = false) }
        else if (summary != null) _state.update { it.copy(summary = summary) }
        refresh()
    }

    /** Fresh list and totals for the year and search shown. */
    fun refresh() {
        pages.clear(); summaries.clear()
        loadList(); loadSummary()
    }

    fun setYear(year: String?) {
        if (year == _state.value.year) return
        _state.update { it.copy(year = year) }
        showOrLoad(); loadSummary()
    }

    fun setQuery(q: String) {
        _state.update { it.copy(query = q) }
        searchJob?.cancel()
        searchJob = viewModelScope.launch { delay(300); showOrLoad() }
    }

    private fun showOrLoad() {
        val cached = pages[key]
        if (cached != null) {
            listJob?.cancel()
            _state.update { it.copy(items = cached.data, total = cached.total, next = cached.next, loading = false, error = null) }
        } else loadList()
    }

    private fun loadList() {
        val k = key; val s = _state.value
        listJob?.cancel()
        _state.update { it.copy(loading = it.items.isEmpty() || pages[k] == null, error = null) }
        listJob = viewModelScope.launch {
            try {
                val page = repo.page(s.year, s.query, 0)
                pages[k] = page
                if (key == k) _state.update { it.copy(items = page.data, total = page.total, next = page.next, loading = false) }
            } catch (e: Exception) {
                if (key == k) _state.update { it.copy(loading = false, error = reason(e)) }
            }
        }
    }

    private fun loadSummary() {
        val year = _state.value.year
        summaries[year]?.let { s -> _state.update { it.copy(summary = s) }; return }
        viewModelScope.launch {
            runCatching { repo.summary(year) }.onSuccess { s ->
                summaries[year] = s
                if (_state.value.year == year) _state.update { it.copy(summary = s) }
            }
        }
    }

    fun loadMore() {
        val s = _state.value
        val from = s.next ?: return
        if (s.loadingMore) return
        val k = key
        _state.update { it.copy(loadingMore = true) }
        viewModelScope.launch {
            try {
                val more = repo.page(s.year, s.query, from)
                val ids = s.items.map { it.id }.toSet()
                val page = InvoicePage(s.items + more.data.filter { it.id !in ids }, more.total, more.next)
                pages[k] = page
                if (key == k) _state.update { it.copy(items = page.data, total = page.total, next = page.next) }
            } catch (e: Exception) {
                _state.update { it.copy(message = reason(e)) }
            } finally {
                _state.update { it.copy(loadingMore = false) }
            }
        }
    }

    // ── Adding ──────────────────────────────────────────────────────────────
    fun startManual() {
        resetDraft()
        _state.update { it.copy(draft = InvoiceDraft(id = ++drafts)) }
    }

    /**
     * A photo or a chosen picture: [scanJpeg] (a smaller copy) goes to Gemini, the [original] to Google Drive, both at once.
     * [thumbJpeg] is the small preview kept with the invoice.
     */
    fun addPicture(original: ByteArray, mime: String, scanJpeg: ByteArray, thumbJpeg: ByteArray?) {
        resetDraft()
        val ext = when (mime) { "image/png" -> "png"; "image/webp" -> "webp"; "image/heic" -> "heic"; else -> "jpg" }
        val name = "Invoice " + clock().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH.mm")) + ".$ext"
        this.original = Triple(original, mime, name)
        this.thumbJpeg = thumbJpeg
        val id = ++drafts
        _state.update { it.copy(draft = InvoiceDraft(picture = thumbJpeg ?: scanJpeg, reading = true, id = id)) }
        startUpload(id)
        readJob = viewModelScope.launch {
            try {
                val read = repo.scan(scanJpeg)
                updateDraft(id) { d -> d.copy(fields = merge(read, typed), reading = false) }
            } catch (e: Exception) {
                updateDraft(id) { it.copy(reading = false, readError = reason(e)) }
            }
        }
    }

    fun retryUpload() { _state.value.draft?.let { if (original != null) startUpload(it.id) } }

    private fun startUpload(id: Int) {
        val (bytes, mime, name) = original ?: return
        updateDraft(id) { it.copy(upload = Upload.Sending(0f), error = null) }
        upload = viewModelScope.async {
            try {
                repo.uploadPicture(bytes, name, mime) { f -> updateDraft(id) { d -> if (d.upload is Upload.Sending) d.copy(upload = Upload.Sending(f)) else d } }
                    .also { file -> updateDraft(id) { it.copy(upload = Upload.Done(file)) } }
            } catch (e: Exception) {
                updateDraft(id) { it.copy(upload = Upload.Failed(driveReason(e))) }
                null
            }
        }
    }

    fun editDraft(fields: InvoiceFields) {
        val d = _state.value.draft ?: return
        // Remember what was typed while Gemini is reading, so its answer doesn't overwrite it
        if (d.reading) typed = fields
        updateDraft(d.id) { it.copy(fields = fields) }
    }

    fun saveDraft(withoutPicture: Boolean = false) {
        val d = _state.value.draft ?: return
        if (d.saving) return
        val sending = upload.takeIf { original != null && !withoutPicture }
        val thumb = thumbJpeg
        updateDraft(d.id) { it.copy(saving = true, error = null) }
        viewModelScope.launch {
            try {
                val file = sending?.await()
                if (sending != null && file == null) { updateDraft(d.id) { it.copy(saving = false) }; return@launch }
                val saved = repo.add(d.fields, thumb, file)
                changed({ listOf(saved) + it }, +1)
                // Another one may have been begun meanwhile: that one stays
                if (_state.value.draft?.id == d.id) closeDraft()
                _state.update { it.copy(message = if (file != null) "Invoice saved. The picture is in Google Drive." else "Invoice saved.") }
            } catch (e: Exception) {
                updateDraft(d.id) { it.copy(saving = false, error = reason(e)) }
            }
        }
    }

    fun closeDraft() { resetDraft(); _state.update { it.copy(draft = null) } }

    private fun resetDraft() {
        readJob?.cancel(); readJob = null
        upload?.cancel(); upload = null
        original = null; thumbJpeg = null; typed = InvoiceFields()
    }

    private fun updateDraft(id: Int, f: (InvoiceDraft) -> InvoiceDraft) = _state.update { s -> s.draft?.takeIf { it.id == id }?.let { s.copy(draft = f(it)) } ?: s }

    // ── Changing ────────────────────────────────────────────────────────────
    fun save(id: String, fields: InvoiceFields, done: (ok: Boolean) -> Unit = {}) {
        viewModelScope.launch {
            try {
                val saved = repo.edit(id, fields)
                changed({ list -> list.map { if (it.id == id) saved else it } })
                _state.update { it.copy(message = "Invoice saved.") }
                done(true)
            } catch (e: Exception) { _state.update { it.copy(message = reason(e)) }; done(false) }
        }
    }

    fun delete(id: String) {
        viewModelScope.launch {
            try {
                repo.delete(id)
                changed({ list -> list.filter { it.id != id } }, -1)
                _state.update { it.copy(message = "Invoice deleted.") }
            } catch (e: Exception) { _state.update { it.copy(message = reason(e)) } }
        }
    }

    fun dismissMessage() = _state.update { it.copy(message = null) }

    suspend fun thumb(inv: InvoiceDto): ByteArray? = runCatching { repo.thumb(inv) }.getOrNull()
    suspend fun picture(id: String): ByteArray? = runCatching { repo.picture(id) }.getOrNull()

    /** After an add, edit or delete: patch the list shown, forget other kept lists, refresh the totals. */
    private fun changed(apply: (List<InvoiceDto>) -> List<InvoiceDto>, countDelta: Int = 0) {
        val s = _state.value
        val page = InvoicePage(apply(s.items), s.total + countDelta, s.next)
        pages.clear(); summaries.clear()
        pages[key] = page
        _state.update { it.copy(items = page.data, total = page.total) }
        loadSummary()
    }

    private fun reason(e: Throwable): String = when (e) {
        is AuthExpiredException -> "Sign in again to see your invoices."
        is ApiException -> e.message ?: "The website said no."
        is IOException -> "No connection. Try again when you’re online."
        else -> e.message ?: "Something went wrong."
    }

    private fun driveReason(e: Throwable): String = when (e) {
        is DriveNotConnectedException -> "Google Drive isn’t connected. Sign in to the website with Google to connect it."
        else -> "The picture didn’t reach Google Drive: " + reason(e)
    }

    companion object {
        /** Gemini's reading, with whatever was typed meanwhile kept. */
        fun merge(read: InvoiceFields, typed: InvoiceFields): InvoiceFields {
            val blank = InvoiceFields()
            fun pick(r: String, t: String, b: String) = if (t != b) t else r
            return InvoiceFields(
                vendorName = pick(read.vendorName, typed.vendorName, blank.vendorName), amount = pick(read.amount, typed.amount, blank.amount),
                tax = pick(read.tax, typed.tax, blank.tax), date = pick(read.date, typed.date, blank.date), dueDate = pick(read.dueDate, typed.dueDate, blank.dueDate),
                category = pick(read.category, typed.category, blank.category), status = pick(read.status, typed.status, blank.status),
                description = pick(read.description, typed.description, blank.description), currency = pick(read.currency, typed.currency, blank.currency),
                gstNumber = pick(read.gstNumber, typed.gstNumber, blank.gstNumber), vendorAddress = pick(read.vendorAddress, typed.vendorAddress, blank.vendorAddress),
            )
        }
    }
}
