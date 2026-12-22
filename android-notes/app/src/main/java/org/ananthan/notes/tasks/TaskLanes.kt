package org.ananthan.notes.tasks

/** A heading in the task list: one of your groups, a linked vendor/project/person, "No group", or Done. */
data class Lane(val key: String, val title: String, val kind: Kind, val tasks: List<TaskEntity>) {
    enum class Kind { Mine, Linked, None, Done }
}

/** A group the filter can show or hide, with how many open tasks it holds. */
data class LaneOption(val key: String, val title: String, val kind: Lane.Kind, val open: Int)

const val NO_GROUP = "none"
const val DONE = "done"

/** The heading a task belongs under, as on the website: a link wins, then your group (if it still exists). */
fun laneKey(t: TaskEntity, groupIds: Set<String>): String = when {
    t.vendorId != null -> "v:${t.vendorId}"
    t.taskGroupId != null && t.taskGroupId in groupIds -> "g:${t.taskGroupId}"
    else -> NO_GROUP
}

/** Website order first, then newest first. Deliberately not by due date. */
private val inLane = compareBy<TaskEntity, Double?>(nullsLast()) { it.sortOrder }.thenByDescending { it.createdAt ?: "" }

/**
 * Tasks under their headings: your groups A–Z, then linked ones A–Z, then No group, then Done.
 * [shown] limits it to those headings (empty: all). Empty headings are left out.
 */
fun laneTasks(tasks: List<TaskEntity>, groups: List<MyGroup>, shown: Set<String> = emptySet()): List<Lane> {
    val ids = groups.map { it.id }.toSet()
    val names = groups.associate { "g:${it.id}" to it.name }
    val visible = tasks.filter { shown.isEmpty() || laneKey(it, ids) in shown }
    val (done, open) = visible.partition { it.done }
    val byKey = open.groupBy { laneKey(it, ids) }
    val lanes = byKey.map { (key, list) ->
        when {
            key.startsWith("g:") -> Lane(key, names.getValue(key), Lane.Kind.Mine, list.sortedWith(inLane))
            key.startsWith("v:") -> Lane(key, list.firstNotNullOfOrNull { it.vendorName } ?: "Linked", Lane.Kind.Linked, list.sortedWith(inLane))
            else -> Lane(key, "No group", Lane.Kind.None, list.sortedWith(inLane))
        }
    }.sortedWith(compareBy<Lane> { it.kind.ordinal }.thenBy { it.title.lowercase() })
    val doneLane = done.takeIf { it.isNotEmpty() }?.let { d -> Lane(DONE, "Done", Lane.Kind.Done, d.sortedByDescending { it.completedAt ?: it.updatedAt ?: "" }) }
    return lanes + listOfNotNull(doneLane)
}

/** Everything the filter offers: all your groups (even empty), linked headings that have tasks, and No group. */
fun laneOptions(tasks: List<TaskEntity>, groups: List<MyGroup>): List<LaneOption> {
    val ids = groups.map { it.id }.toSet()
    val open = tasks.filter { !it.done }.groupingBy { laneKey(it, ids) }.eachCount()
    val mine = groups.sortedBy { it.name.lowercase() }.map { LaneOption("g:${it.id}", it.name, Lane.Kind.Mine, open["g:${it.id}"] ?: 0) }
    val linked = tasks.filter { it.vendorId != null }.groupBy { "v:${it.vendorId}" }
        .map { (key, list) -> LaneOption(key, list.firstNotNullOfOrNull { it.vendorName } ?: "Linked", Lane.Kind.Linked, open[key] ?: 0) }
        .sortedBy { it.title.lowercase() }
    return mine + linked + LaneOption(NO_GROUP, "No group", Lane.Kind.None, open[NO_GROUP] ?: 0)
}
