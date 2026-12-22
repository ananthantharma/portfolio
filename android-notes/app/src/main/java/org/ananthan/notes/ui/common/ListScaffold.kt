package org.ananthan.notes.ui.common

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyGridScope
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp

/** Puts one item across the whole grid width. */
fun LazyGridScope.full(key: Any? = null, content: @Composable () -> Unit) = item(key = key, span = { GridItemSpan(maxLineSpan) }) { content() }

/**
 * A screen headed by a painted landscape banner with the title on it. The back button floats
 * over the banner and stays reachable while scrolling. Content is a grid (painted cards fill
 * one cell; use [full] for rows that span the width).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PaintedHeaderScreen(
    title: String,
    seed: String,
    tint: Color,
    onBack: () -> Unit,
    refreshing: Boolean,
    onRefresh: () -> Unit,
    subtitle: String? = null,
    floating: @Composable () -> Unit = {},
    content: LazyGridScope.() -> Unit,
) {
    val grid = rememberLazyGridState()
    val scrolledPast by remember { derivedStateOf { grid.firstVisibleItemIndex > 0 } }
    Scaffold(floatingActionButton = floating) { padding ->
        PullToRefreshBox(isRefreshing = refreshing, onRefresh = onRefresh, modifier = Modifier.padding(bottom = padding.calculateBottomPadding()).fillMaxSize()) {
            LazyVerticalGrid(
                state = grid,
                columns = GridCells.Adaptive(100.dp),
                contentPadding = PaddingValues(bottom = 110.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
                modifier = Modifier.fillMaxSize(),
            ) {
                full("banner") {
                    Box(Modifier.fillMaxWidth().height(150.dp)) {
                        PaintedScene(seed, tint, Modifier.fillMaxSize())
                        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0.45f to Color.Transparent, 1f to Color.Black.copy(alpha = 0.30f))))
                        Column(Modifier.align(Alignment.BottomStart).padding(horizontal = 22.dp, vertical = 14.dp)) {
                            if (subtitle != null) Text(subtitle.uppercase(), style = MaterialTheme.typography.labelSmall, color = Color.White.copy(alpha = 0.9f))
                            Text(title, style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Light, color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
                content()
            }
            IconButton(
                onClick = onBack,
                modifier = Modifier.statusBarsPadding().padding(8.dp).size(44.dp).clip(CircleShape)
                    .background(if (scrolledPast) MaterialTheme.colorScheme.surfaceContainerLowest else Color.White.copy(alpha = 0.35f)),
            ) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Back", tint = if (scrolledPast) MaterialTheme.colorScheme.onSurface else Color.White) }
        }
    }
}

/** Grid padding for rows inside [PaintedHeaderScreen]. */
val RowPad = Modifier.padding(horizontal = 22.dp)
