package org.ananthan.notes.ui.tasks

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Mic
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import org.ananthan.notes.api.DraftTask
import org.ananthan.notes.ui.common.PaintedScene
import org.ananthan.notes.ui.theme.Paper

/** Listening → Gemini thinking → review the proposed tasks. */
@OptIn(ExperimentalMaterial3Api::class)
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
    ModalBottomSheet(onDismissRequest = { speech.cancel(); onDismiss() }, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = MaterialTheme.colorScheme.background) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 22.dp).navigationBarsPadding().padding(bottom = 16.dp)) {
            when {
                review != null -> ReviewList(review, onEditDraft, onRemoveDraft, onSave, onDismiss)
                thinking -> Thinking(speech.partial)
                else -> Listening(speech)
            }
        }
    }
}

@Composable
private fun Listening(speech: SpeechController) {
    val scale by animateFloatAsState(1f + speech.level * 0.18f, label = "pulse")
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        Text(if (speech.listening) "Listening…" else "Tap to speak", style = MaterialTheme.typography.headlineSmall)
        Text("Say one or more tasks, with dates and checklists — \u201cbuy milk, eggs and bread tomorrow\u201d.",
            style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center,
            modifier = Modifier.padding(top = 6.dp))
        Spacer(Modifier.height(26.dp))
        Box(contentAlignment = Alignment.Center, modifier = Modifier.size(170.dp)) {
            Box(Modifier.size(150.dp).scale(scale).clip(CircleShape).background(Paper.Coral.copy(alpha = 0.18f)))
            Surface(onClick = { if (speech.listening) speech.stop() else speech.start() }, shape = CircleShape, modifier = Modifier.size(120.dp)) {
                Box(contentAlignment = Alignment.Center) {
                    PaintedScene("voice-orb", Paper.Coral, Modifier.size(120.dp))
                    Icon(Icons.Outlined.Mic, if (speech.listening) "Stop" else "Speak", tint = Color.White, modifier = Modifier.size(40.dp))
                }
            }
        }
        Spacer(Modifier.height(18.dp))
        Text(speech.partial.ifEmpty { " " }, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Normal, textAlign = TextAlign.Center,
            modifier = Modifier.heightIn(min = 48.dp))
        speech.error?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyMedium, textAlign = TextAlign.Center) }
        if (speech.listening) TextButton(onClick = speech::stop) { Text("I'm done") }
    }
}

@Composable
private fun Thinking(heard: String) {
    Column(Modifier.fillMaxWidth().padding(vertical = 24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Icon(Icons.Outlined.AutoAwesome, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(32.dp))
        Spacer(Modifier.height(10.dp))
        Text("Turning that into tasks…", style = MaterialTheme.typography.headlineSmall)
        Spacer(Modifier.height(6.dp))
        Text("\u201c$heard\u201d", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
        Spacer(Modifier.height(18.dp))
        LinearProgressIndicator(Modifier.fillMaxWidth().clip(RoundedCornerShape(50)))
    }
}

@Composable
internal fun androidx.compose.foundation.layout.ColumnScope.ReviewList(review: Review, onEdit: (Int, DraftTask) -> Unit, onRemove: (Int) -> Unit, onSave: () -> Unit, onCancel: () -> Unit,
    source: String = "what you said", extra: @Composable () -> Unit = {}) {
    Text(if (review.drafts.size == 1) "1 task" else "${review.drafts.size} tasks", style = MaterialTheme.typography.headlineSmall)
    Text(if (review.fromGemini) "Gemini's reading of $source. Edit anything, then add." else "Couldn't reach Gemini, so here's $source as one task.",
        style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
    Spacer(Modifier.height(14.dp))
    Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        review.drafts.forEachIndexed { i, d ->
            Surface(shape = RoundedCornerShape(16.dp), color = MaterialTheme.colorScheme.surfaceContainerLowest,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)) {
                Column(Modifier.padding(start = 14.dp, end = 4.dp, top = 6.dp, bottom = 12.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        OutlinedTextField(d.title, { onEdit(i, d.copy(title = it)) }, Modifier.weight(1f), singleLine = true, label = { Text("Task") })
                        IconButton(onClick = { onRemove(i) }) { Icon(Icons.Outlined.Close, "Remove") }
                    }
                    val meta = listOfNotNull(dueLabel(d.dueDate), d.priority.takeIf { it != "None" }?.let { "$it priority" }).joinToString(" · ")
                    if (meta.isNotEmpty()) Text(meta.uppercase(), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary, modifier = Modifier.padding(top = 8.dp))
                    if (d.notes.isNotBlank()) Text(d.notes, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 4.dp, end = 10.dp))
                    d.subtasks.forEach { s ->
                        Row(Modifier.padding(top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                            Box(Modifier.size(14.dp).clip(CircleShape).background(MaterialTheme.colorScheme.outlineVariant))
                            Spacer(Modifier.width(10.dp))
                            Text(s, style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                }
            }
        }
    }
    extra()
    Spacer(Modifier.height(16.dp))
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        TextButton(onClick = onCancel, modifier = Modifier.weight(1f)) { Text("Discard") }
        Button(onClick = onSave, shape = RoundedCornerShape(50), modifier = Modifier.weight(2f).height(50.dp)) {
            Text(if (review.drafts.size == 1) "Add task" else "Add ${review.drafts.size} tasks")
        }
    }
}
