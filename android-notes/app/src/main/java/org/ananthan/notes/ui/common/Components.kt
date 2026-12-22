package org.ananthan.notes.ui.common

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CloudDone
import androidx.compose.material.icons.rounded.CloudOff
import androidx.compose.material.icons.rounded.CloudUpload
import androidx.compose.material.icons.rounded.Flag
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.Sync
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import org.ananthan.notes.data.PageEntity

/** A page in a list: title, first words, date and markers. */
@Composable
fun PageCard(page: PageEntity, onClick: () -> Unit, modifier: Modifier = Modifier, accent: Color? = null, subtitle: String? = null) {
    Card(
        onClick = onClick,
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLowest),
        border = androidx.compose.foundation.BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)),
    ) {
        Row(Modifier.padding(16.dp)) {
            Box(Modifier.padding(top = 6.dp).size(8.dp).clip(CircleShape).background(accent ?: accentFor(page.sectionId ?: page.notebookId ?: page.id)))
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(page.title.ifBlank { "Untitled" }, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Normal, maxLines = 2, overflow = TextOverflow.Ellipsis)
                if (page.preview.isNotBlank()) {
                    Spacer(Modifier.height(4.dp))
                    Text(page.preview, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
                Spacer(Modifier.height(8.dp))
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    val date = friendlyDate(page.noteDate ?: page.updatedAt)
                    val meta = listOfNotNull(subtitle, date.ifEmpty { null }).joinToString(" · ")
                    if (meta.isNotEmpty()) Text(meta.uppercase(), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.outline)
                    Spacer(Modifier.weight(1f))
                    if (page.isLocalOnly) TinyIcon(Icons.Rounded.CloudUpload, "Not synced yet", MaterialTheme.colorScheme.tertiary)
                    else if (page.hasLocalCopy) TinyIcon(Icons.Rounded.CloudDone, "Available offline", MaterialTheme.colorScheme.outline)
                    if (page.isFlagged) TinyIcon(Icons.Rounded.Flag, "Flagged", Color(0xFFEF4444))
                    if (page.isStarred) TinyIcon(Icons.Rounded.Star, "Starred", Color(0xFFF59E0B))
                }
            }
        }
    }
}

@Composable
fun TinyIcon(icon: ImageVector, description: String, tint: Color) =
    Icon(icon, contentDescription = description, tint = tint, modifier = Modifier.size(16.dp))

/** Small heading above a group, with an optional action on the right. */
@Composable
fun GroupHeader(text: String, modifier: Modifier = Modifier, description: String? = null, action: String? = null, onAction: () -> Unit = {}) {
    Column(modifier.fillMaxWidth().padding(top = 22.dp, bottom = 10.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(text, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Light, modifier = Modifier.weight(1f))
            if (action != null) Text(action.uppercase(), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.clip(RoundedCornerShape(8.dp)).clickable(onClick = onAction).padding(horizontal = 8.dp, vertical = 6.dp))
        }
        if (description != null) {
            Spacer(Modifier.height(4.dp))
            Text(description, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

/** Status line under the top bar: signed out, offline, or changes waiting. */
@Composable
fun StatusBanners(signedOut: Boolean, offline: Boolean, pending: Int, onSignIn: () -> Unit, modifier: Modifier = Modifier) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        AnimatedVisibility(signedOut, enter = expandVertically() + fadeIn(), exit = shrinkVertically() + fadeOut()) {
            Surface(shape = RoundedCornerShape(16.dp), color = MaterialTheme.colorScheme.errorContainer) {
                Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 8.dp, top = 8.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Rounded.WarningAmber, null, tint = MaterialTheme.colorScheme.onErrorContainer)
                    Spacer(Modifier.width(12.dp))
                    Text("Signed out — sign in again", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onErrorContainer, modifier = Modifier.weight(1f))
                    FilledTonalButton(onClick = onSignIn) { Text("Sign in") }
                }
            }
        }
        AnimatedVisibility(offline && !signedOut, enter = expandVertically() + fadeIn(), exit = shrinkVertically() + fadeOut()) {
            StatusChip(Icons.Rounded.CloudOff, "Offline — showing notes saved on this phone")
        }
        AnimatedVisibility(pending > 0, enter = expandVertically() + fadeIn(), exit = shrinkVertically() + fadeOut()) {
            StatusChip(Icons.Rounded.Sync, if (pending == 1) "1 change waiting to sync" else "$pending changes waiting to sync")
        }
    }
}

@Composable
fun StatusChip(icon: ImageVector, text: String) {
    Surface(shape = RoundedCornerShape(50), color = MaterialTheme.colorScheme.secondaryContainer.copy(alpha = 0.7f)) {
        Row(Modifier.padding(horizontal = 12.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSecondaryContainer)
            Spacer(Modifier.width(8.dp))
            Text(text, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSecondaryContainer)
        }
    }
}

/** Friendly placeholder for an empty list. */
@Composable
fun EmptyState(icon: ImageVector, title: String, body: String, modifier: Modifier = Modifier) {
    Column(modifier.fillMaxWidth().padding(vertical = 48.dp, horizontal = 32.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(84.dp).clip(androidx.compose.foundation.shape.CircleShape), contentAlignment = Alignment.Center) {
            PaintedScene(title, wash(null, title), Modifier.matchParentSize())
            Icon(icon, null, Modifier.size(34.dp), tint = Color.White)
        }
        Spacer(Modifier.height(16.dp))
        Text(title, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Light)
        Spacer(Modifier.height(4.dp))
        Text(body, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = androidx.compose.ui.text.style.TextAlign.Center)
    }
}

val ScreenPadding = PaddingValues(horizontal = 20.dp)
