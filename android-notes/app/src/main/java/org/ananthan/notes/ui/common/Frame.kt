package org.ananthan.notes.ui.common

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

private val SheetTop = RoundedCornerShape(topStart = 18.dp, topEnd = 18.dp)

/**
 * Every screen: its name and tools on the frame, and the content on a white sheet under it, as on
 * the website's notes page. [content] gets the room to leave free at the bottom of a list.
 */
@Composable
fun Frame(
    top: @Composable () -> Unit,
    modifier: Modifier = Modifier,
    floating: @Composable () -> Unit = {},
    foot: (@Composable () -> Unit)? = null,
    snackbar: SnackbarHostState? = null,
    content: @Composable BoxScope.(bottom: Dp) -> Unit,
) {
    Scaffold(
        modifier = modifier,
        containerColor = MaterialTheme.colorScheme.background,
        topBar = top,
        bottomBar = { foot?.invoke() },
        floatingActionButton = floating,
        snackbarHost = { if (snackbar != null) SnackbarHost(snackbar) },
    ) { pad ->
        val dir = LocalLayoutDirection.current
        Surface(
            Modifier.padding(PaddingValues(start = pad.calculateStartPadding(dir), top = pad.calculateTopPadding(), end = pad.calculateEndPadding(dir))).fillMaxSize(),
            shape = SheetTop, color = MaterialTheme.colorScheme.surface, contentColor = MaterialTheme.colorScheme.onSurface,
            // The end of a list can be scrolled out from behind the keyboard; a foot stands on the keyboard and does this itself
        ) { Box(Modifier.fillMaxSize().then(if (foot == null) Modifier.imePadding() else Modifier)) { content(pad.calculateBottomPadding()) } }
    }
}

/** The line at the top: back, a mark, the name with a line under it, and tools. */
@Composable
fun FrameTop(
    title: String,
    modifier: Modifier = Modifier,
    line: AnnotatedString? = null,
    onBack: (() -> Unit)? = null,
    lead: (@Composable () -> Unit)? = null,
    actions: @Composable RowScope.() -> Unit = {},
) {
    Row(
        modifier.statusBarsPadding().fillMaxWidth().heightIn(min = 56.dp).padding(start = if (onBack == null) 16.dp else 4.dp, end = 6.dp, top = 2.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (onBack != null) TopTool(Icons.AutoMirrored.Outlined.ArrowBack, "Back", onBack, tint = MaterialTheme.colorScheme.onSurface)
        if (lead != null) { lead(); Spacer(Modifier.width(10.dp)) }
        Column(Modifier.weight(1f).padding(end = 8.dp)) {
            Text(title, style = MaterialTheme.typography.headlineSmall, color = MaterialTheme.colorScheme.onBackground, maxLines = 1, overflow = TextOverflow.Ellipsis,
                modifier = Modifier.semantics { heading() })
            if (!line.isNullOrEmpty()) Text(line, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        actions()
    }
}

/** A tool on the frame. */
@Composable
fun TopTool(icon: ImageVector, label: String, onClick: () -> Unit, modifier: Modifier = Modifier, tint: Color = MaterialTheme.colorScheme.onSurfaceVariant, enabled: Boolean = true) =
    IconButton(onClick = onClick, modifier = modifier.size(44.dp), enabled = enabled) { Icon(icon, label, Modifier.size(22.dp), tint = if (enabled) tint else tint.copy(alpha = 0.4f)) }

/** You, at the top of the main tabs: opens the settings. */
@Composable
fun AccountButton(account: String?, onClick: () -> Unit) {
    IconButton(onClick = onClick, modifier = Modifier.size(44.dp)) {
        Surface(shape = CircleShape, color = MaterialTheme.colorScheme.primaryContainer, contentColor = MaterialTheme.colorScheme.onPrimaryContainer, modifier = Modifier.size(30.dp)) {
            Box(contentAlignment = Alignment.Center) {
                Text((account?.firstOrNull() ?: 'A').uppercase(), style = MaterialTheme.typography.titleSmall, modifier = Modifier.semantics { contentDescription = "Settings" })
            }
        }
    }
}
