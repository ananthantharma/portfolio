package org.ananthan.notes.tasks

import java.time.LocalDate

/** One tap to narrow whatever the list shows. Not remembered, unlike the choice of groups. */
enum class Focus(val label: String) { Overdue("Overdue"), Today("Due today"), Week("Next 7 days"), High("High priority") }

private fun TaskEntity.fits(focus: Focus, today: LocalDate): Boolean {
    val due = dueDay
    val day = today.toString()
    return when (focus) {
        Focus.Overdue -> due != null && due < day
        Focus.Today -> due == day
        Focus.Week -> due != null && due > day && due <= today.plusDays(7).toString()
        Focus.High -> priority == "High"
    }
}

/** Every focus that would show something, with how many open tasks it holds. */
fun focusCounts(lanes: List<Lane>, today: LocalDate): List<Pair<Focus, Int>> {
    val open = lanes.filter { it.kind != Lane.Kind.Done }.flatMap { it.tasks }
    return Focus.entries.map { f -> f to open.count { it.fits(f, today) } }.filter { it.second > 0 }
}

/** The lanes with only the tasks that fit [focus] (open ones) and hold every word of [query]; headings left empty go. */
fun narrow(lanes: List<Lane>, focus: Focus?, query: String, today: LocalDate): List<Lane> {
    val words = query.lowercase().split(' ').filter { it.isNotBlank() }
    if (focus == null && words.isEmpty()) return lanes
    return lanes.filter { focus == null || it.kind != Lane.Kind.Done }.mapNotNull { lane ->
        lane.tasks.filter { t ->
            (focus == null || t.fits(focus, today)) && (words.isEmpty() || run {
                val text = (listOf(t.title, t.notes, lane.title, t.vendorName, t.sourcePageTitle, t.tabName) + t.subtasks.map { it.title }).filterNotNull().joinToString(" ").lowercase()
                words.all { it in text }
            })
        }.takeIf { it.isNotEmpty() }?.let { lane.copy(tasks = it) }
    }
}
