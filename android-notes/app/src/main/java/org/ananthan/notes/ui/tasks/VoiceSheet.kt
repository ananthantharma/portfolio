package org.ananthan.notes.ui.tasks

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.Mic
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.cancel
import org.ananthan.notes.api.DraftTask
import org.ananthan.notes.ui.common.Field
import org.ananthan.notes.ui.common.Line
import org.ananthan.notes.ui.common.LineButton
import org.ananthan.notes.ui.common.MainButton
import org.ananthan.notes.ui.common.PaintedScene
import org.ananthan.notes.ui.common.Say
import org.ananthan.notes.ui.common.Sheet
import org.ananthan.notes.ui.common.SoftButton

/** Listening → Gemini thinking → review the proposed tasks. */
@Composable
fun VoiceSheet(
    speech: SpeechController,
    thinking: Boolean,
    review: Review?,
    onDismiss: () -> Unit,
    onEditDraft: (Int, DraftTask) -> Unit,
    onRemoveDraft: (Int) -> Unit,
    onSave: () -> Unit,
) {
    Sheet(onDismiss, scrolls = false) {
        when {
            review != null -> ReviewList(review, onEditDraft, onRemoveDraft, onSave, onDismiss)
            thinking -> Reading("Turning that into tasks…", "\u201c${speech.partial}\u201d")
            else -> Listening(speech.listening, speech.partial, speech.level, speech.error, speech::start, speech::stop)
        }
    }
}

@Composable
internal fun Listening(listening: Boolean, partial: String, level: Float, error: String?, onStart: () -> Unit, onStop: () -> Unit) {
    val scale by animateFloatAsState(1f + level * 0.2f, label = "pulse")
    val c = MaterialTheme.colorScheme
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        Text(if (listening) "Listening…" else "Tap to speak", style = MaterialTheme.typography.headlineSmall)
        Text("Say one or more tasks, with dates and checklists: \u201cbuy milk, eggs and bread tomorrow\u201d.",
            style = MaterialTheme.typography.bodyMedium, color = c.onSurfaceVariant, textAlign = TextAlign.Center, modifier = Modifier.widthIn(max = 320.dp).padding(top = 4.dp))
        Box(Modifier.padding(top = 18.dp).size(150.dp), contentAlignment = Alignment.Center) {
            Box(Modifier.size(126.dp).scale(scale).clip(CircleShape).background(c.primary.copy(alpha = 0.14f)))
            Surface(onClick = { if (listening) onStop() else onStart() }, shape = CircleShape, modifier = Modifier.size(100.dp)) {
                Box(contentAlignment = Alignment.Center) {
                    PaintedScene("voice-orb", Modifier.matchParentSize())
                    Icon(Icons.Outlined.Mic, if (listening) "Stop" else "Speak", tint = Color.White, modifier = Modifier.size(36.dp))
                }
            }
        }
        Text(partial.ifEmpty { " " }, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Normal, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 14.dp).heightIn(min = 46.dp))
        if (error != null) Text(error, color = c.error, style = MaterialTheme.typography.bodyMedium, textAlign = TextAlign.Center)
        if (listening) SoftButton(onStop, Modifier.padding(top = 8.dp)) { Say("I'm done") }
    }
}

@Composable
internal fun ColumnScope.ReviewList(review: Review, onEdit: (Int, DraftTask) -> Unit, onRemove: (Int) -> Unit, onSave: () -> Unit, onCancel: () -> Unit,
    source: String = "what you said", extra: @Composable () -> Unit = {}) {
    val c = MaterialTheme.colorScheme
    SheetIntro(if (review.drafts.size == 1) "1 task" else "${review.drafts.size} tasks",
        if (review.fromGemini) "Gemini's reading of $source. Edit anything, then add." else "Couldn't reach Gemini, so here's $source as one task.")
    Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState())) {
        review.drafts.forEachIndexed { i, d ->
            if (i > 0) Line()
            Column(Modifier.padding(top = if (i == 0) 0.dp else 10.dp, bottom = 12.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Field(d.title, { onEdit(i, d.copy(title = it)) }, Modifier.weight(1f), label = { Text("Task") }, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
                    IconButton({ onRemove(i) }, Modifier.padding(start = 4.dp).size(44.dp)) { Icon(Icons.Outlined.Close, "Remove", tint = c.onSurfaceVariant) }
                }
                val due = dueLabel(d.dueDate)
                if (due != null || d.priority != "None") Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    if (due != null) Fact(Icons.Outlined.CalendarMonth, due, if (due.startsWith("Overdue")) c.error else c.primary)
                    if (d.priority != "None") Fact(Icons.Outlined.Flag, "${d.priority} priority", priorityColor(d.priority) ?: c.onSurface)
                }
                if (d.notes.isNotBlank()) Text(d.notes, style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant, modifier = Modifier.padding(top = 6.dp, end = 10.dp))
                d.subtasks.forEach { s ->
                    Row(Modifier.padding(top = 7.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(15.dp).border(1.5.dp, c.outline.copy(alpha = 0.7f), CircleShape))
                        Text(s, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(start = 10.dp))
                    }
                }
            }
        }
    }
    extra()
    Row(Modifier.padding(top = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        LineButton(onCancel, Modifier.weight(1f)) { Say("Discard") }
        MainButton(onSave, Modifier.weight(2f)) { Say(if (review.drafts.size == 1) "Add task" else "Add ${review.drafts.size} tasks") }
    }
}

@Composable
private fun Fact(icon: ImageVector, text: String, ink: Color) = Row(verticalAlignment = Alignment.CenterVertically) {
    Icon(icon, null, Modifier.size(16.dp), tint = ink)
    Text(text, style = MaterialTheme.typography.labelLarge, color = ink, modifier = Modifier.padding(start = 6.dp))
}
