package org.ananthan.notes.greetings

import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import java.io.File

/**
 * Greetings live on the website, where the daily task reads them, so changes go straight there.
 * The last answer is kept on the phone so the screen opens at once and still shows something offline.
 */
class GreetingsRepository(private val dir: File, private val remote: GreetingsRemote, private val io: CoroutineDispatcher = Dispatchers.IO) {
    private val json = Json { ignoreUnknownKeys = true }
    private val file get() = File(dir, "greetings.json")
    /** One request at a time: each answer is the whole page, so a late one must not undo a newer one. */
    private val turn = Mutex()

    fun cached(): GreetingsState? = runCatching { if (file.exists()) json.decodeFromString(GreetingsState.serializer(), file.readText()) else null }.getOrNull()

    suspend fun load(): GreetingsState = turn.withLock { remote.greetings().also { keep(it) } }
    suspend fun change(change: JsonObject): GreetingsState = turn.withLock { remote.changeGreetings(change).also { keep(it) } }

    /** Forgets the phone's copy (this account may not see it). */
    suspend fun forget() = withContext(io) { file.delete(); Unit }

    private suspend fun keep(s: GreetingsState) = withContext(io) {
        runCatching { dir.mkdirs(); val tmp = File(dir, "greetings.json.tmp"); tmp.writeText(json.encodeToString(GreetingsState.serializer(), s)); tmp.renameTo(file) }
        Unit
    }
}
