package org.ananthan.notes.api

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.KSerializer
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.add
import kotlinx.serialization.json.put
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.JsonObject
import okhttp3.HttpUrl
import org.ananthan.notes.invoices.toBody
import okhttp3.MultipartBody
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import kotlinx.serialization.json.JsonElement
import org.ananthan.notes.records.str
import kotlinx.serialization.json.jsonObject
import org.ananthan.notes.stocks.AlertBody
import org.ananthan.notes.stocks.AlertChange
import org.ananthan.notes.stocks.FollowBody
import org.ananthan.notes.stocks.LastRefresh
import org.ananthan.notes.stocks.Overview
import org.ananthan.notes.stocks.RefreshBody
import org.ananthan.notes.stocks.RefreshReply
import org.ananthan.notes.stocks.SearchReply
import org.ananthan.notes.stocks.SearchResult
import org.ananthan.notes.stocks.StockDetail
import org.ananthan.notes.stocks.Txn
import org.ananthan.notes.stocks.TxnInput

/** The session is gone (signed out, or it expired): the user must sign in again. */
class AuthExpiredException : IOException("Signed out")

/** The website refused the request. */
class ApiException(val code: Int, message: String) : IOException(message)

/** The website's notes, as the app needs them (a fake stands in for it in tests). */
interface NotesRemote {
    suspend fun notebooks(): List<NotebookDto>
    suspend fun sections(notebookId: String): List<SectionDto>
    suspend fun pagesInSection(sectionId: String): List<PageDto>
    suspend fun pagesInNotebook(notebookId: String): List<PageDto>
    /** Flagged pages from every notebook (titles and details only). */
    suspend fun flagged(): List<PageDto>
    suspend fun page(id: String): PageDto?
    suspend fun search(query: String): List<PageDto>
    suspend fun updateTabs(id: String, tabs: List<TabDto>): PageDto
    suspend fun updateFields(id: String, fields: Map<String, Boolean>): PageDto
    suspend fun createPage(title: String, sectionId: String?, notebookId: String?, tabs: List<TabDto>): PageDto
    suspend fun account(): String?
}

/** The website's tasks (to-dos) and the spoken-task helper. */
interface TasksRemote {
    /** Open tasks plus those finished in the last 30 days. */
    suspend fun tasks(): List<TaskDto>
    /** Your own groups, A–Z. */
    suspend fun taskGroups(): List<TaskGroupDto>
    suspend fun createTask(body: NewTaskBody): TaskDto
    suspend fun updateTask(id: String, changes: TaskChanges): TaskDto
    /** Gemini (on the website) turns a spoken transcript into proposed tasks. */
    suspend fun voiceTasks(text: String, today: String, timeZone: String): List<DraftTask>
}

/** The website's stock tracker. Needs the account's stocks permission (403 without it). */
interface StocksRemote {
    suspend fun stocks(): Overview
    suspend fun stock(symbol: String): StockDetail
    suspend fun searchStocks(query: String): List<SearchResult>
    suspend fun follow(symbol: String, name: String?)
    suspend fun unfollow(symbol: String, withTrades: Boolean)
    suspend fun addTrade(input: TxnInput): Txn
    suspend fun deleteTrade(id: String)
    /** Changes a trade (the website checks a sale against the shares held then). */
    suspend fun editTrade(id: String, input: TxnInput)
    /** A trade history exported from another app; [preview] saves nothing. */
    suspend fun importTrades(csv: String, preview: Boolean): org.ananthan.notes.stocks.ImportResult
    /** A ticker changed: moves the trades from [from] to [to], everywhere or only in portfolio [account]. */
    suspend fun renameSymbol(from: String, to: String, account: String?): org.ananthan.notes.stocks.RenameResult
    suspend fun addAlert(symbol: String, direction: String, price: Double)
    /** [action] is "delete" or "seen". */
    suspend fun changeAlert(symbol: String, id: String, action: String)
    /** Ask the website to update prices; [auto] only does it when they are over 3 hours old. */
    suspend fun refreshPrices(auto: Boolean): LastRefresh?
}

/** Talks to the website's notes API with the signed-in session cookie. */
class NotesApi(
    private val baseUrl: HttpUrl,
    private val client: OkHttpClient,
    private val cookie: () -> String?,
) : NotesRemote, TasksRemote, StocksRemote, FilesRemote, RememberRemote, org.ananthan.notes.invoices.InvoicesRemote, org.ananthan.notes.greetings.GreetingsRemote {
    internal val json = Json { ignoreUnknownKeys = true; explicitNulls = false; encodeDefaults = true; coerceInputValues = true }
    private val jsonType = "application/json".toMediaType()

    override suspend fun notebooks(): List<NotebookDto> = getList("api/notes/categories", emptyMap(), NotebookDto.serializer())

    override suspend fun sections(notebookId: String): List<SectionDto> =
        getList("api/notes/sections", mapOf("categoryId" to notebookId), SectionDto.serializer())

    override suspend fun pagesInSection(sectionId: String): List<PageDto> =
        getList("api/notes/pages", mapOf("sectionId" to sectionId, "summary" to "titles"), PageDto.serializer())

    override suspend fun pagesInNotebook(notebookId: String): List<PageDto> =
        getList("api/notes/pages", mapOf("categoryId" to notebookId, "summary" to "titles"), PageDto.serializer())

    /** Full page with every tab's content; null when it no longer exists. */
    override suspend fun flagged(): List<PageDto> =
        getList("api/notes/pages", mapOf("isFlagged" to "true", "summary" to "titles"), PageDto.serializer())

    override suspend fun page(id: String): PageDto? = try {
        call(Request.Builder().url(url("api/notes/pages/$id")).get(), PageDto.serializer())
    } catch (e: ApiException) {
        if (e.code == 404) null else throw e
    }

    override suspend fun search(query: String): List<PageDto> =
        getList("api/notes/pages", mapOf("search" to query, "summary" to "titles"), PageDto.serializer())
            .filter { it.type == null || it.type == "page" }

    /** Replaces the page's tabs. A tab with `_id = null` is new: the key is left out (`explicitNulls = false`). */
    override suspend fun updateTabs(id: String, tabs: List<TabDto>): PageDto {
        val body = json.encodeToString(TabsBody.serializer(), TabsBody(tabs))
        return call(Request.Builder().url(url("api/notes/pages/$id")).put(body.toRequestBody(jsonType)), PageDto.serializer())!!
    }

    override suspend fun createPage(title: String, sectionId: String?, notebookId: String?, tabs: List<TabDto>): PageDto {
        val body = json.encodeToString(
            CreatePageBody.serializer(),
            CreatePageBody(title, sectionId, if (sectionId == null) notebookId else null, tabs),
        )
        return call(Request.Builder().url(url("api/notes/pages")).post(body.toRequestBody(jsonType)), PageDto.serializer())!!
    }

    /** Star or flag a page: sends only these boolean fields. */
    override suspend fun updateFields(id: String, fields: Map<String, Boolean>): PageDto {
        val body = json.encodeToString(kotlinx.serialization.json.JsonObject.serializer(),
            kotlinx.serialization.json.JsonObject(fields.mapValues { kotlinx.serialization.json.JsonPrimitive(it.value) }))
        return call(Request.Builder().url(url("api/notes/pages/$id")).put(body.toRequestBody(jsonType)), PageDto.serializer())!!
    }

    override suspend fun tasks(): List<TaskDto> = getList("api/todos", emptyMap(), TaskDto.serializer())

    override suspend fun taskGroups(): List<TaskGroupDto> = getList("api/task-groups", emptyMap(), TaskGroupDto.serializer())

    override suspend fun createTask(body: NewTaskBody): TaskDto =
        post("api/todos", json.encodeToString(NewTaskBody.serializer(), body), TaskDto.serializer())

    override suspend fun updateTask(id: String, changes: TaskChanges): TaskDto {
        val body = json.encodeToString(TaskChanges.serializer(), changes)
        return call(Request.Builder().url(url("api/todos/$id")).put(body.toRequestBody(jsonType)), TaskDto.serializer())!!
    }

    override suspend fun voiceTasks(text: String, today: String, timeZone: String): List<DraftTask> =
        post("api/gemini/voice-tasks", json.encodeToString(VoiceBody.serializer(), VoiceBody(text, today, timeZone)), VoiceReply.serializer()).tasks

    override suspend fun captureTask(text: String?, imageBase64: String?, mimeType: String?): DraftTask {
        val image = imageBase64?.let { ImagePart(it, mimeType ?: "image/jpeg") }
        return post("api/gemini/task-capture", json.encodeToString(CaptureBody.serializer(), CaptureBody(text?.takeIf { it.isNotBlank() }, image)), DraftTask.serializer())
    }

    /**
     * Gemini reads a contact out of pasted text and/or a screenshot, through the website's own Gemini
     * endpoint (the key stays on the website), with the website's prompt. Throws when nothing was found.
     */
    suspend fun readContact(text: String?, image: ByteArray?, mime: String?): JsonObject {
        val body = buildJsonObject {
            put("apiKey", "GEMINI_SCOPED")
            put("model", "gemini-flash-latest")
            put("prompt", org.ananthan.notes.records.contactPrompt(text))
            if (image != null) put("attachments", kotlinx.serialization.json.buildJsonArray {
                add(buildJsonObject {
                    put("type", "image"); put("mimeType", mime ?: "image/jpeg")
                    put("content", "data:${mime ?: "image/jpeg"};base64," + java.util.Base64.getEncoder().encodeToString(image))
                })
            })
        }
        val reply = plain(Request.Builder().url(url("api/gemini/generate")).post(body.toString().toRequestBody(jsonType)), GeminiText.serializer())
        return org.ananthan.notes.records.parseContactReply(reply.text.orEmpty())
            ?: throw ApiException(422, "Couldn’t find contact details in that. Try a signature block, a business card or a profile.")
    }

    override suspend fun startDriveUpload(name: String, type: String, size: Long, folder: DriveFolder): String {
        val body = json.encodeToString(DriveStartBody.serializer(), DriveStartBody(name = name, type = type, folderName = folder.folderName, size = size))
        val reply = drive(Request.Builder().url(url("api/drive/files")).post(body.toRequestBody(jsonType)), DriveStartReply.serializer())
        return reply.uploadUrl ?: throw ApiException(500, reply.error ?: "Could not start the upload")
    }

    override suspend fun sendDrivePiece(uploadUrl: String, bytes: ByteArray, from: Long, total: Long): DriveFile? {
        val form = MultipartBody.Builder().setType(MultipartBody.FORM)
            .addFormDataPart("action", "upload_chunk")
            .addFormDataPart("chunk", "chunk", bytes.toRequestBody("application/octet-stream".toMediaType()))
            .addFormDataPart("uploadUrl", uploadUrl)
            .addFormDataPart("contentRange", "bytes $from-${from + bytes.size - 1}/$total")
            .build()
        val reply = drive(Request.Builder().url(url("api/drive/files")).post(form), DrivePieceReply.serializer())
        return if (reply.status == 308) null else reply.file ?: throw ApiException(500, "The upload did not finish")
    }

    /** Drive routes: plain JSON; 401/403 mean Google Drive isn't connected for this account. */
    private suspend fun <T> drive(builder: Request.Builder, data: KSerializer<T>): T = withContext(Dispatchers.IO) {
        client.newCall(builder.authed().build()).execute().use { res ->
            val text = res.body.string()
            when {
                res.code == 401 || res.code == 403 -> throw DriveNotConnectedException()
                !res.isSuccessful -> throw ApiException(res.code, errorText(text) ?: "HTTP ${res.code}")
                else -> json.decodeFromString(data, text)
            }
        }
    }

    override suspend fun attachToTask(taskId: String, file: DriveFile, size: Long): TaskDto {
        val body = TaskFileBody(file.id, file.name, file.mimeType ?: "application/octet-stream", size, file.webViewLink)
        return post("api/todos/${seg(taskId)}/attachments", json.encodeToString(TaskFileBody.serializer(), body), TaskDto.serializer())
    }

    override suspend fun removeTaskFile(taskId: String, fileId: String): TaskDto {
        val u = url("api/todos/${seg(taskId)}/attachments").newBuilder().addQueryParameter("attachmentId", fileId).build()
        return call(Request.Builder().url(u).delete(), TaskDto.serializer())!!
    }

    override suspend fun pageFiles(pageId: String): List<PageFileDto> = getList("api/notes/pages/${seg(pageId)}/attachments", emptyMap(), PageFileDto.serializer())

    override suspend fun attachToPage(pageId: String, file: DriveFile, size: Long): PageFileDto {
        val form = MultipartBody.Builder().setType(MultipartBody.FORM)
            .addFormDataPart("pageId", pageId).addFormDataPart("storageType", "drive")
            .addFormDataPart("filename", file.name).addFormDataPart("contentType", file.mimeType ?: "application/octet-stream")
            .addFormDataPart("size", size.toString()).addFormDataPart("fileId", file.id)
            .addFormDataPart("webViewLink", file.webViewLink ?: "https://drive.google.com/file/d/${file.id}/view")
            .build()
        return call(Request.Builder().url(url("api/attachments")).post(form), PageFileDto.serializer())!!
    }

    override suspend fun removePageFile(id: String) {
        call(Request.Builder().url(url("api/attachments/${seg(id)}")).delete(), JsonElement.serializer())
    }

    /** One URL path segment (ids are never allowed to add path parts). */
    // ── Contacts and bookmarks (mirrored by RecordsRepository) ─────────────
    /** The website's contacts list. */
    val contacts = object : org.ananthan.notes.records.RecordRemote {
        override suspend fun list(): List<kotlinx.serialization.json.JsonObject> =
            getList("api/contacts", emptyMap(), kotlinx.serialization.json.JsonObject.serializer())
        override suspend fun create(clientId: String, fields: kotlinx.serialization.json.JsonObject): String {
            val body = kotlinx.serialization.json.JsonObject(fields + ("clientId" to kotlinx.serialization.json.JsonPrimitive(clientId)))
            val doc = post("api/contacts", body.toString(), kotlinx.serialization.json.JsonObject.serializer())
            return doc.str("_id") ?: throw ApiException(500, "No id")
        }
        override suspend fun update(serverId: String, fields: kotlinx.serialization.json.JsonObject) {
            call(Request.Builder().url(url("api/contacts/${seg(serverId)}")).put(fields.toString().toRequestBody(jsonType)), JsonElement.serializer())
        }
        override suspend fun delete(serverId: String) {
            try { call(Request.Builder().url(url("api/contacts/${seg(serverId)}")).delete(), JsonElement.serializer()) }
            catch (e: ApiException) { if (e.code != 404) throw e }
        }
    }

    /** The website's bookmarks (a plain-JSON API, not the usual envelope). */
    val bookmarks = object : org.ananthan.notes.records.RecordRemote {
        override suspend fun list(): List<kotlinx.serialization.json.JsonObject> =
            (plain(Request.Builder().url(url("api/bookmarks")).get(), JsonElement.serializer()) as? kotlinx.serialization.json.JsonObject)
                ?.get("bookmarks")?.let { it as? kotlinx.serialization.json.JsonArray }?.mapNotNull { it as? kotlinx.serialization.json.JsonObject } ?: emptyList()
        override suspend fun create(clientId: String, fields: kotlinx.serialization.json.JsonObject): String {
            val body = kotlinx.serialization.json.JsonObject(fields + ("clientId" to kotlinx.serialization.json.JsonPrimitive(clientId)))
            val res = plainBody("api/bookmarks", "POST", body.toString()) as? kotlinx.serialization.json.JsonObject
            return res?.str("id") ?: throw ApiException(500, "No id")
        }
        override suspend fun update(serverId: String, fields: kotlinx.serialization.json.JsonObject) {
            plainBody("api/bookmarks/${seg(serverId)}", "PUT", fields.toString())
        }
        override suspend fun delete(serverId: String) {
            try { plain(Request.Builder().url(url("api/bookmarks/${seg(serverId)}")).delete(), JsonElement.serializer()) }
            catch (e: ApiException) { if (e.code != 404) throw e }
        }
    }

    /** Counts an open (for "Recent" and "Most used" on the website); failures don't matter. */
    suspend fun bookmarkOpened(serverId: String) {
        runCatching { plainBody("api/bookmarks/${seg(serverId)}", "PUT", """{"opened":true}""") }
    }

    /** Title, description and site name read from a web page, for a new bookmark. */
    suspend fun linkPreview(link: String): kotlinx.serialization.json.JsonObject? = runCatching {
        plain(Request.Builder().url(url("api/bookmarks/preview").newBuilder().addQueryParameter("url", link).build()).get(), JsonElement.serializer())
            as? kotlinx.serialization.json.JsonObject
    }.getOrNull()

    /** The small preview of a picture bookmark. */
    suspend fun bookmarkThumb(serverId: String): ByteArray? = withContext(Dispatchers.IO) {
        runCatching {
            client.newCall(Request.Builder().url(url("api/bookmarks/thumb/${seg(serverId)}")).get().authed().build()).execute().use { res ->
                if (res.isSuccessful) res.body.bytes() else null
            }
        }.getOrNull()
    }

    // ── Remember ────────────────────────────────────────────────────────────
    override suspend fun rememberList(): List<RememberDto> = getList("api/remember", emptyMap(), RememberDto.serializer())

    override suspend fun park(clientId: String, text: String, picture: java.io.File?): RememberDto {
        val body = okhttp3.MultipartBody.Builder().setType(okhttp3.MultipartBody.FORM)
            .addFormDataPart("clientId", clientId)
            .addFormDataPart("text", text)
            .apply { picture?.let { addFormDataPart("file", "Photo.jpg", it.asRequestBody("image/jpeg".toMediaType())) } }
            .build()
        return call(Request.Builder().url(url("api/remember")).post(body), RememberDto.serializer())!!
    }

    override suspend fun editRemember(id: String, text: String): RememberDto =
        call(Request.Builder().url(url("api/remember/${seg(id)}")).patch(json.encodeToString(TextBody.serializer(), TextBody(text)).toRequestBody(jsonType)),
            RememberDto.serializer())!!

    override suspend fun deleteRemember(id: String) {
        try {
            call(Request.Builder().url(url("api/remember/${seg(id)}")).delete(), JsonElement.serializer())
        } catch (e: ApiException) {
            if (e.code != 404) throw e
        }
    }

    override suspend fun rememberFile(id: String, fileId: String): ByteArray = withContext(Dispatchers.IO) {
        client.newCall(Request.Builder().url(url("api/remember/${seg(id)}/files/${seg(fileId)}")).get().authed().build()).execute().use { res ->
            when {
                res.code == 401 -> throw AuthExpiredException()
                !res.isSuccessful -> throw ApiException(res.code, "HTTP ${res.code}")
                else -> res.body.bytes()
            }
        }
    }

    private fun seg(id: String) = java.net.URLEncoder.encode(id, "UTF-8")

    // Stock routes answer with plain JSON (no {success, data} wrapper)
    override suspend fun stocks(): Overview = plain(Request.Builder().url(url("api/stocks")).get(), Overview.serializer())

    override suspend fun stock(symbol: String): StockDetail =
        plain(Request.Builder().url(url("api/stocks/symbol").newBuilder().addPathSegment(symbol).build()).get(), StockDetail.serializer())

    override suspend fun searchStocks(query: String): List<SearchResult> =
        plain(Request.Builder().url(url("api/stocks/search").newBuilder().addQueryParameter("q", query).build()).get(), SearchReply.serializer()).results

    override suspend fun follow(symbol: String, name: String?) {
        plainBody("api/stocks/follow", "POST", json.encodeToString(FollowBody.serializer(), FollowBody(symbol.trim().uppercase(), name)))
    }

    override suspend fun unfollow(symbol: String, withTrades: Boolean) {
        val u = url("api/stocks/follow").newBuilder().addQueryParameter("symbol", symbol).apply { if (withTrades) addQueryParameter("trades", "1") }.build()
        plain(Request.Builder().url(u).delete(), JsonElement.serializer())
    }

    override suspend fun addTrade(input: TxnInput): Txn =
        json.decodeFromJsonElement(Txn.serializer(), plainBody("api/stocks/transactions", "POST", json.encodeToString(TxnInput.serializer(), input)).jsonObject.getValue("transaction"))

    override suspend fun deleteTrade(id: String) {
        plain(Request.Builder().url(url("api/stocks/transactions").newBuilder().addPathSegment(id).build()).delete(), JsonElement.serializer())
    }

    override suspend fun editTrade(id: String, input: TxnInput) {
        plain(Request.Builder().url(url("api/stocks/transactions").newBuilder().addPathSegment(id).build())
            .patch(json.encodeToString(TxnInput.serializer(), input).toRequestBody(jsonType)), JsonElement.serializer())
    }

    override suspend fun renameSymbol(from: String, to: String, account: String?): org.ananthan.notes.stocks.RenameResult {
        val body = buildJsonObject { put("from", from); put("to", to); if (account != null) put("account", account) }
        return json.decodeFromJsonElement(org.ananthan.notes.stocks.RenameResult.serializer(), plainBody("api/stocks/rename", "POST", body.toString()))
    }

    override suspend fun importTrades(csv: String, preview: Boolean): org.ananthan.notes.stocks.ImportResult {
        val body = kotlinx.serialization.json.buildJsonObject {
            put("csv", kotlinx.serialization.json.JsonPrimitive(csv)); put("preview", kotlinx.serialization.json.JsonPrimitive(preview))
        }
        return json.decodeFromJsonElement(org.ananthan.notes.stocks.ImportResult.serializer(), plainBody("api/stocks/import", "POST", body.toString()))
    }

    override suspend fun addAlert(symbol: String, direction: String, price: Double) {
        plainBody("api/stocks/alerts", "POST", json.encodeToString(AlertBody.serializer(), AlertBody(symbol, direction, price)))
    }

    override suspend fun changeAlert(symbol: String, id: String, action: String) {
        plainBody("api/stocks/alerts", "PATCH", json.encodeToString(AlertChange.serializer(), AlertChange(symbol, id, action)))
    }

    override suspend fun refreshPrices(auto: Boolean): LastRefresh? =
        json.decodeFromJsonElement(RefreshReply.serializer(), plainBody("api/stocks/refresh", "POST", json.encodeToString(RefreshBody.serializer(), RefreshBody(auto)))).result

    // ── Invoices ────────────────────────────────────────────────────────────
    override suspend fun invoices(year: String?, query: String?, offset: Int, limit: Int): org.ananthan.notes.invoices.InvoicePage {
        val u = url("api/invoices").newBuilder().apply {
            if (year != null) addQueryParameter("year", year)
            if (!query.isNullOrBlank()) addQueryParameter("q", query.trim())
            addQueryParameter("offset", offset.toString()); addQueryParameter("limit", limit.toString())
        }.build()
        return plain(Request.Builder().url(u).get(), org.ananthan.notes.invoices.InvoicePage.serializer())
    }

    override suspend fun invoiceSummary(year: String?): org.ananthan.notes.invoices.InvoiceSummary {
        val u = url("api/invoices/summary").newBuilder().apply { if (year != null) addQueryParameter("year", year) }.build()
        return plain(Request.Builder().url(u).get(), org.ananthan.notes.invoices.InvoiceSummary.serializer())
    }

    override suspend fun scanInvoice(jpeg: ByteArray): org.ananthan.notes.invoices.InvoiceFields {
        val form = MultipartBody.Builder().setType(MultipartBody.FORM)
            .addFormDataPart("file", "invoice.jpg", jpeg.toRequestBody("image/jpeg".toMediaType())).build()
        val reply = plain(Request.Builder().url(url("api/invoices/scan")).post(form), kotlinx.serialization.json.JsonObject.serializer())
        val data = reply["data"] as? kotlinx.serialization.json.JsonObject ?: throw ApiException(422, "Couldn’t read that invoice. Try a clearer picture.")
        return org.ananthan.notes.invoices.fieldsFromScan(data)
    }

    override suspend fun addInvoice(fields: org.ananthan.notes.invoices.InvoiceFields, thumbJpeg: ByteArray?, drive: DriveFile?): org.ananthan.notes.invoices.InvoiceDto =
        invoiceReply(plainBody("api/invoices", "POST", fields.toBody(thumbJpeg, drive).toString()))

    override suspend fun editInvoice(id: String, fields: org.ananthan.notes.invoices.InvoiceFields): org.ananthan.notes.invoices.InvoiceDto =
        invoiceReply(plainBody("api/invoices/${seg(id)}", "PUT", fields.toBody(withPictures = false).toString()))

    override suspend fun deleteInvoice(id: String) {
        plain(Request.Builder().url(url("api/invoices/${seg(id)}")).delete(), JsonElement.serializer())
    }

    override suspend fun invoiceThumb(id: String, version: String): ByteArray? =
        bytes(url("api/invoices/${seg(id)}/thumb").newBuilder().addQueryParameter("v", version).build())

    override suspend fun invoicePicture(id: String): ByteArray? = bytes(url("api/invoices/${seg(id)}/picture"))

    // ── Greetings ───────────────────────────────────────────────────────────
    override suspend fun greetings(): org.ananthan.notes.greetings.GreetingsState =
        plain(Request.Builder().url(url("api/greetings")).get(), org.ananthan.notes.greetings.GreetingsState.serializer())

    override suspend fun changeGreetings(change: JsonObject): org.ananthan.notes.greetings.GreetingsState =
        json.decodeFromJsonElement(org.ananthan.notes.greetings.GreetingsState.serializer(), plainBody("api/greetings", "POST", change.toString()))

    private fun invoiceReply(reply: JsonElement) =
        json.decodeFromJsonElement(org.ananthan.notes.invoices.InvoiceDto.serializer(), (reply as kotlinx.serialization.json.JsonObject)["data"]!!)

    /** A picture's bytes; null when there is none (404). */
    private suspend fun bytes(u: HttpUrl): ByteArray? = withContext(Dispatchers.IO) {
        client.newCall(Request.Builder().url(u).get().authed().build()).execute().use { res ->
            when {
                res.code == 404 -> null
                res.code == 401 -> throw AuthExpiredException()
                !res.isSuccessful -> throw ApiException(res.code, errorText(res.body.string()) ?: "HTTP ${res.code}")
                else -> res.body.bytes()
            }
        }
    }

    private suspend fun plainBody(path: String, method: String, body: String): JsonElement =
        plain(Request.Builder().url(url(path)).method(method, body.toRequestBody(jsonType)), JsonElement.serializer())

    private suspend fun <T> plain(builder: Request.Builder, data: KSerializer<T>): T = withContext(Dispatchers.IO) {
        client.newCall(builder.authed().build()).execute().use { res ->
            val text = res.body.string()
            when {
                res.code == 401 -> throw AuthExpiredException()
                !res.isSuccessful -> throw ApiException(res.code, errorText(text) ?: "HTTP ${res.code}")
                else -> json.decodeFromString(data, text)
            }
        }
    }

    private suspend fun <T> post(path: String, body: String, data: KSerializer<T>): T =
        call(Request.Builder().url(url(path)).post(body.toRequestBody(jsonType)), data)!!

    /** Email of the signed-in account, or null when signed out. */
    override suspend fun account(): String? = withContext(Dispatchers.IO) {
        val req = Request.Builder().url(url("api/auth/session")).get().authed().build()
        client.newCall(req).execute().use { res ->
            if (!res.isSuccessful) return@withContext null
            val text = res.body.string()
            if (text.isBlank() || text == "{}") null else json.decodeFromString(SessionDto.serializer(), text).user?.email
        }
    }

    private suspend fun <T> getList(path: String, query: Map<String, String>, item: KSerializer<T>): List<T> {
        val url = url(path).newBuilder().apply { query.forEach { (k, v) -> addQueryParameter(k, v) } }.build()
        return call(Request.Builder().url(url).get(), ListSerializer(item)) ?: emptyList()
    }

    private suspend fun <T> call(builder: Request.Builder, data: KSerializer<T>): T? = withContext(Dispatchers.IO) {
        client.newCall(builder.authed().build()).execute().use { res ->
            val text = res.body.string()
            when {
                res.code == 401 -> throw AuthExpiredException()
                !res.isSuccessful -> throw ApiException(res.code, errorText(text) ?: "HTTP ${res.code}")
                else -> json.decodeFromString(Envelope.serializer(data), text).data
            }
        }
    }

    private fun errorText(body: String): String? = try {
        json.decodeFromString(Envelope.serializer(kotlinx.serialization.json.JsonElement.serializer()), body).error
    } catch (_: Exception) {
        null
    }

    private fun Request.Builder.authed() = apply { cookie()?.let { header("Cookie", it) } }

    private fun url(path: String): HttpUrl = baseUrl.resolve(path)!!
}

@kotlinx.serialization.Serializable
private data class TextBody(val text: String)
