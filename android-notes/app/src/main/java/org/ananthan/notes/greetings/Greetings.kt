package org.ananthan.notes.greetings

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.time.LocalDate
import java.time.Year

/** Someone who gets birthday or holiday messages (or a child, whose parent is the contact). */
@Serializable
data class GreetingPerson(
    @SerialName("_id") val id: String = "",
    val name: String = "",
    /** What you call them. */
    val nickname: String = "",
    /** The exact name in the phone's contacts. Messages go here. */
    val contact: String = "",
    /** Birthday; 0 when not known. */
    val month: Int = 0,
    val day: Int = 0,
    val isChild: Boolean = false,
    val note: String = "",
    val removed: Boolean = false,
    /** Ids of the holidays that apply. */
    val holidays: List<String> = emptyList(),
) : java.io.Serializable {
    val shownName get() = nickname.ifBlank { name }
}

@Serializable
data class GreetingHoliday(
    @SerialName("_id") val id: String = "",
    val name: String = "",
    /** YYYY-MM-DD; when it repeats, only the month and day count. */
    val date: String = "",
    val repeats: Boolean = false,
    /** Sets the tone; each person gets their own wording. */
    val sample: String = "",
) : java.io.Serializable

@Serializable
data class SentGreeting(
    @SerialName("_id") val id: String,
    val date: String = "",
    val contact: String = "",
    val occasion: String = "",
    val text: String = "",
    /** sending, sent, failed or already_wished. */
    val status: String = "sending",
    val detail: String = "",
)

/** Everything on the Greetings page, as the website sends it after every load and change. */
@Serializable
data class GreetingsState(
    val people: List<GreetingPerson> = emptyList(),
    val holidays: List<GreetingHoliday> = emptyList(),
    val sent: List<SentGreeting> = emptyList(),
    val contacts: List<String> = emptyList(),
    val paused: Boolean = false,
    /** Today in Toronto, by the website's clock. */
    val today: String,
)

/** The website's Greetings page. Owner only (403 for anyone else). */
interface GreetingsRemote {
    suspend fun greetings(): GreetingsState
    /** Makes one change (see [GreetingChange]) and returns the page as it is afterwards. */
    suspend fun changeGreetings(change: JsonObject): GreetingsState
}

/** The changes the website accepts. */
object GreetingChange {
    fun savePerson(p: GreetingPerson) = action("savePerson") {
        if (p.id.isNotEmpty()) put("id", p.id)
        put("name", p.name); put("nickname", p.nickname); put("contact", p.contact)
        put("month", p.month); put("day", p.day); put("isChild", p.isChild); put("note", p.note)
        put("holidays", JsonArray(p.holidays.map(::JsonPrimitive)))
    }
    fun setRemoved(id: String, on: Boolean) = action("setRemoved") { put("id", id); put("on", on) }
    fun tick(personId: String, holidayId: String, on: Boolean) = action("tick") { put("id", personId); put("holidayId", holidayId); put("on", on) }
    fun tickAll(holidayId: String, on: Boolean) = action("tickAll") { put("holidayId", holidayId); put("on", on) }
    fun saveHoliday(h: GreetingHoliday, everyone: Boolean) = action("saveHoliday") {
        if (h.id.isNotEmpty()) put("id", h.id)
        put("name", h.name); put("date", h.date); put("repeats", h.repeats); put("sample", h.sample); put("everyone", everyone)
    }
    fun deleteHoliday(id: String) = action("deleteHoliday") { put("id", id) }
    fun setPaused(on: Boolean) = action("setPaused") { put("on", on) }
    fun import(data: JsonElement) = action("import") { put("data", data) }

    private fun action(name: String, fill: kotlinx.serialization.json.JsonObjectBuilder.() -> Unit) = buildJsonObject { put("action", name); fill() }
}

// ── Dates (the same rules as the website's src/lib/greetings.ts) ──────────────
/** Feb 29 becomes Feb 28 in ordinary years; null when it is not a real date. */
private fun inYear(year: Int, month: Int, day: Int): LocalDate? =
    runCatching { LocalDate.of(year, month, if (month == 2 && day == 29 && !Year.isLeap(year.toLong())) 28 else day) }.getOrNull()

/** The next time a month and day come round, today included. */
fun nextDate(month: Int, day: Int, today: LocalDate): LocalDate? {
    val thisYear = inYear(today.year, month, day) ?: return null
    return if (thisYear >= today) thisYear else inYear(today.year + 1, month, day)
}

fun GreetingPerson.nextBirthday(today: LocalDate): LocalDate? = if (month == 0 || day == 0) null else nextDate(month, day, today)

/** Null once a holiday with its own date each year has passed. */
fun GreetingHoliday.next(today: LocalDate): LocalDate? {
    val d = runCatching { LocalDate.parse(date) }.getOrNull() ?: return null
    return if (repeats) nextDate(d.monthValue, d.dayOfMonth, today) else d.takeIf { it >= today }
}

/** Holiday greetings go to the contact themselves, so they never apply to a child's entry. */
fun GreetingPerson.gets(h: GreetingHoliday) = !removed && !isChild && h.id in holidays

fun contactKey(contact: String) = contact.trim().lowercase()

/** A coming day with messages: whose birthday or which holiday, and how many contacts get one. */
data class ComingUp(val date: LocalDate, val names: List<String>, val messages: Int)

/** The next few days with something to send. One message per contact per day, however much it covers. */
fun comingUp(s: GreetingsState, limit: Int = 3): List<ComingUp> {
    val today = runCatching { LocalDate.parse(s.today) }.getOrNull() ?: return emptyList()
    val due = mutableListOf<Triple<LocalDate, String, String>>() // date, occasion, contact
    for (p in s.people) {
        if (p.removed || p.contact.isBlank()) continue
        p.nextBirthday(today)?.let { due += Triple(it, p.shownName, contactKey(p.contact)) }
        for (h in s.holidays) if (p.gets(h)) h.next(today)?.let { due += Triple(it, h.name, contactKey(p.contact)) }
    }
    return due.groupBy { it.first }.toSortedMap().entries.take(limit)
        .map { (date, l) -> ComingUp(date, l.map { it.second }.distinct(), l.map { it.third }.distinct().size) }
}
