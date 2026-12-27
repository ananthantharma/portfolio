package org.ananthan.notes.ui.common

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.Sync
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** Under the top line: signed out, offline, or changes waiting. */
@Composable
fun StatusBanners(signedOut: Boolean, offline: Boolean, pending: Int, onSignIn: () -> Unit, modifier: Modifier = Modifier) {
    Column(modifier) {
        val enter = expandVertically() + fadeIn()
        val exit = shrinkVertically() + fadeOut()
        AnimatedVisibility(signedOut, enter = enter, exit = exit) { StatusStrip(Icons.Outlined.ErrorOutline, "Signed out — sign in again", problem = true, action = "Sign in", onAction = onSignIn) }
        AnimatedVisibility(offline && !signedOut, enter = enter, exit = exit) { StatusStrip(Icons.Outlined.CloudOff, "Offline — showing notes saved on this phone") }
        AnimatedVisibility(pending > 0, enter = enter, exit = exit) { StatusStrip(Icons.Outlined.Sync, if (pending == 1) "1 change waiting to sync" else "$pending changes waiting to sync") }
    }
}

/** One quiet line about how things stand. */
@Composable
fun StatusStrip(icon: ImageVector, text: String, modifier: Modifier = Modifier, problem: Boolean = false, action: String? = null, onAction: () -> Unit = {}) {
    val c = MaterialTheme.colorScheme
    val ink = if (problem) c.onErrorContainer else c.onSecondaryContainer
    Row(modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp).clip(RoundedCornerShape(10.dp)).background(if (problem) c.errorContainer else c.secondaryContainer).heightIn(min = 36.dp).padding(start = 12.dp),
        verticalAlignment = Alignment.CenterVertically) {
        Icon(icon, null, Modifier.size(17.dp), tint = ink)
        Text(text, style = MaterialTheme.typography.labelLarge, color = ink, modifier = Modifier.weight(1f).padding(start = 9.dp, top = 8.dp, bottom = 8.dp, end = 12.dp))
        if (action != null) Text(action, style = MaterialTheme.typography.labelLarge, color = ink, modifier = Modifier.clip(RoundedCornerShape(10.dp)).clickable(onClick = onAction).padding(horizontal = 14.dp, vertical = 12.dp))
    }
}

/** Corners and a thin edge for a picture: screenshots and bills are mostly white and would melt into the page. */
@Composable
fun Modifier.framed(corner: Dp): Modifier {
    val shape = RoundedCornerShape(corner)
    return clip(shape).border(1.dp, MaterialTheme.colorScheme.outlineVariant, shape)
}

/** A whole picture, as wide as there is room for and at most [tallest] high. */
@Composable
fun ColumnScope.BigPicture(image: ImageBitmap, tallest: Dp) = Image(image, "Picture",
    Modifier.align(Alignment.CenterHorizontally).padding(bottom = 12.dp).heightIn(max = tallest).aspectRatio(image.width.toFloat() / image.height).framed(14.dp))

/** What an empty list says: a small painted hill, what belongs here, and how to start. */
@Composable
fun EmptyState(icon: ImageVector, title: String, body: String, modifier: Modifier = Modifier) {
    Column(modifier.fillMaxWidth().padding(vertical = 44.dp, horizontal = 32.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(72.dp).clip(CircleShape), contentAlignment = Alignment.Center) {
            PaintedScene(title, Modifier.matchParentSize())
            Icon(icon, null, Modifier.size(28.dp), tint = Color.White)
        }
        Text(title, style = MaterialTheme.typography.titleLarge, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 14.dp))
        Text(body, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center, modifier = Modifier.widthIn(max = 300.dp).padding(top = 4.dp))
    }
}
