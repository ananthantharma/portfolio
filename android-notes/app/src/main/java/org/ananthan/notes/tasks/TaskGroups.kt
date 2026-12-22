package org.ananthan.notes.tasks

import java.time.LocalDate

enum class TaskGroup(val title: String, val line: String) {
    Overdue("Overdue", "Past their due date"),
    Today("Today", "Due today"),
    Upcoming("Upcoming", "Coming up"),
    NoDate("Anytime", "No due date"),
    Done("Done", "Finished in the last 30 days"),
}

private fun rank(p: String) = when (p) { "High" -> 0; "Medium" -> 1; "Low" -> 2; else -> 3 }

/** Tasks grouped by when they are due; empty groups are left out. */
fun groupTasks(tasks: List<TaskEntity>, today: LocalDate): List<Pair<TaskGroup, List<TaskEntity>>> {
    val todayStr = today.toString()
    val (done, open) = tasks.partition { it.done }
    val byGroup = open.groupBy {
        val d = it.dueDay
        when {
            d == null -> TaskGroup.NoDate
            d < todayStr -> TaskGroup.Overdue
            d == todayStr -> TaskGroup.Today
            else -> TaskGroup.Upcoming
        }
    }
    val order = compareBy<TaskEntity>({ it.dueDay ?: "9999" }, { rank(it.priority) }, { it.title.lowercase() })
    return TaskGroup.entries.mapNotNull { g ->
        val list = if (g == TaskGroup.Done) done.sortedByDescending { it.completedAt ?: it.updatedAt ?: "" } else byGroup[g]?.sortedWith(order)
        list?.takeIf { it.isNotEmpty() }?.let { g to it }
    }
}
