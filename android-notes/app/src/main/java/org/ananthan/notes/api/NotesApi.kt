package org.ananthan.notes.api

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.KSerializer
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import okhttp3.HttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import kotlinx.serialization.json.JsonElement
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
) : NotesRemote, TasksRemote, StocksRemote {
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

    override suspend fun addAlert(symbol: String, direction: String, price: Double) {
        plainBody("api/stocks/alerts", "POST", json.encodeToString(AlertBody.serializer(), AlertBody(symbol, direction, price)))
    }

    override suspend fun changeAlert(symbol: String, id: String, action: String) {
        plainBody("api/stocks/alerts", "PATCH", json.encodeToString(AlertChange.serializer(), AlertChange(symbol, id, action)))
    }

    override suspend fun refreshPrices(auto: Boolean): LastRefresh? =
        json.decodeFromJsonElement(RefreshReply.serializer(), plainBody("api/stocks/refresh", "POST", json.encodeToString(RefreshBody.serializer(), RefreshBody(auto)))).result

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
