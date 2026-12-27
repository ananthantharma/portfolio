package org.ananthan.notes.ui.common

import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.spring
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CloudUpload
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.OfflinePin
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlin.math.sign
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import org.ananthan.notes.data.PageEntity
import org.ananthan.notes.ui.theme.tones

/** The small heading over part of a list, with how many there are and one thing to do. */
@Composable
fun SectionLabel(text: String, modifier: Modifier = Modifier, count: Int? = null, action: String? = null, onAction: () -> Unit = {}) {
    Row(modifier.fillMaxWidth().padding(start = 16.dp, end = 8.dp, top = 14.dp, bottom = 2.dp).heightIn(min = 28.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(text, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.semantics { heading() })
        if (count != null) Text("$count", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.outline, modifier = Modifier.padding(start = 7.dp))
        Spacer(Modifier.weight(1f))
        if (action != null) Text(action, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary,
            modifier = Modifier.clip(RoundedCornerShape(8.dp)).clickable(onClick = onAction).padding(horizontal = 8.dp, vertical = 8.dp))
    }
}

/** One thing in a list: what it is, a quieter line under it, and something at the end. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun ListRow(
    title: String,
    modifier: Modifier = Modifier,
    line: String? = null,
    lines: Int = 1,
    height: Dp = if (line == null) 48.dp else 56.dp,
    lineColor: Color = MaterialTheme.colorScheme.onSurfaceVariant,
    lead: (@Composable () -> Unit)? = null,
    onClick: (() -> Unit)? = null,
    onHold: (() -> Unit)? = null,
    marks: @Composable RowScope.() -> Unit = {},
    end: @Composable RowScope.() -> Unit = {},
) {
    val haptics = LocalHapticFeedback.current
    Row(
        modifier.fillMaxWidth()
            .then(if (onClick != null || onHold != null) Modifier.combinedClickable(onLongClick = onHold?.let { h -> { haptics.performHapticFeedback(HapticFeedbackType.LongPress); h() } }, onClick = onClick ?: {}) else Modifier)
            .heightIn(min = height).padding(horizontal = 16.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (lead != null) { lead(); Spacer(Modifier.width(12.dp)) }
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(title, style = MaterialTheme.typography.titleMedium, maxLines = lines, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                marks()
            }
            if (line != null) Text(line, style = MaterialTheme.typography.bodySmall, color = lineColor, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        end()
    }
}

/** A small mark behind a name: flagged, starred, not synced. */
@Composable
fun Mark(icon: ImageVector, description: String, tint: Color) = Icon(icon, description, Modifier.padding(start = 6.dp).size(15.dp), tint = tint)

/** Behind a name that is only on this phone so far. */
@Composable
fun NotSynced() = Mark(Icons.Outlined.CloudUpload, "Not synced yet", MaterialTheme.tones.due)

/** A page in a list: title, first words, when, and its marks. */
@Composable
fun PageRow(page: PageEntity, onClick: () -> Unit, modifier: Modifier = Modifier, where: String? = null) {
    val date = friendlyDate(page.noteDate ?: page.updatedAt)
    ListRow(page.title.ifBlank { "Untitled" }, modifier, line = listOfNotNull(where, page.preview.ifBlank { null }).joinToString(" · ").ifEmpty { null }, height = 54.dp, onClick = onClick,
        marks = {
            if (page.isFlagged) Mark(Icons.Outlined.Flag, "Flagged", MaterialTheme.tones.high)
            if (page.isStarred) Mark(Icons.Rounded.Star, "Starred", MaterialTheme.tones.star)
        },
        end = {
            Column(Modifier.padding(start = 12.dp), horizontalAlignment = Alignment.End) {
                if (date.isNotEmpty()) Text(date, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.outline)
                if (page.isLocalOnly) Icon(Icons.Outlined.CloudUpload, "Not synced yet", Modifier.padding(top = 3.dp).size(14.dp), tint = MaterialTheme.tones.due)
                else if (page.hasLocalCopy) Icon(Icons.Outlined.OfflinePin, "On this phone", Modifier.padding(top = 3.dp).size(14.dp), tint = MaterialTheme.colorScheme.outline)
            }
        })
}

/** What a swipe does. [stays]: the row springs back (it leaves by itself once the thing is done). */
class SwipeAct(val label: String, val icon: ImageVector, val behind: Color, val ink: Color, val stays: Boolean = false, val run: () -> Unit)

/**
 * A row you can swipe to either side. It happens once, when you let go past a third of the way or after a flick; until
 * then you can pull it back. The same two things are offered to a screen reader as actions.
 */
@Composable
fun Swipeable(right: SwipeAct?, left: SwipeAct?, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    val haptics = LocalHapticFeedback.current
    val toRight by rememberUpdatedState(right)
    val toLeft by rememberUpdatedState(left)
    // Where the row is. Not kept when it leaves the list: brought back with Undo, it is in its place again
    var x by remember { mutableFloatStateOf(0f) }
    var width by remember { mutableIntStateOf(0) }
    val side by remember { derivedStateOf { x.compareTo(0f) } }
    val far by remember { derivedStateOf { width > 0 && abs(x) > width * 0.32f } }
    // A tick under the thumb when letting go would do it
    LaunchedEffect(far) { if (far) haptics.performHapticFeedback(HapticFeedbackType.GestureThresholdActivate) }

    val hold = rememberDraggableState { d -> x = (x + d).coerceIn(if (toLeft == null) 0f else -width.toFloat(), if (toRight == null) 0f else width.toFloat()) }
    // A finger on the row again takes over from this
    suspend fun slide(to: Float, speed: Float = 0f) = hold.drag { animate(x, to, speed, spring(stiffness = Spring.StiffnessMediumLow)) { now, _ -> x = now } }
    val (quick, least) = with(LocalDensity.current) { 400.dp.toPx() to 40.dp.toPx() }
    val letGo: suspend CoroutineScope.(Float) -> Unit = { speed ->
        val act = if (x > 0) toRight else if (x < 0) toLeft else null
        val onward = speed * sign(x)
        when {
            act == null || !(far && onward > -quick || abs(x) > least && onward > quick) -> slide(0f, speed)
            act.stays -> { act.run(); slide(0f) }
            else -> {
                try { slide(sign(x) * width, speed) } finally { act.run() }
                // Still in the list (it couldn't be done): show it again
                delay(800); slide(0f)
            }
        }
    }
    Box(
        modifier.onSizeChanged { width = it.width }
            .semantics { customActions = listOfNotNull(right, left).map { a -> CustomAccessibilityAction(a.label) { a.run(); true } } }
            .draggable(hold, Orientation.Horizontal, reverseDirection = LocalLayoutDirection.current == LayoutDirection.Rtl, onDragStopped = letGo),
        propagateMinConstraints = true,
    ) {
        val act = if (side > 0) right else if (side < 0) left else null
        if (act != null) Row(Modifier.matchParentSize().background(act.behind).padding(horizontal = 20.dp), if (side > 0) Arrangement.Start else Arrangement.End, Alignment.CenterVertically) {
            if (side < 0) Text(act.label, style = MaterialTheme.typography.labelLarge, color = act.ink, modifier = Modifier.padding(end = 10.dp))
            Icon(act.icon, null, Modifier.size(20.dp), tint = act.ink)
            if (side > 0) Text(act.label, style = MaterialTheme.typography.labelLarge, color = act.ink, modifier = Modifier.padding(start = 10.dp))
        }
        Box(Modifier.offset { IntOffset(x.roundToInt(), 0) }.background(MaterialTheme.colorScheme.surface), propagateMinConstraints = true) { content() }
    }
}
