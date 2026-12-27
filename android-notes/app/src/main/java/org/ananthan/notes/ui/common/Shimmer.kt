package org.ananthan.notes.ui.common

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.unit.dp

/** Rows of soft bars while a list loads for the first time. */
@Composable
fun RowBones(count: Int = 6, modifier: Modifier = Modifier) {
    val t = rememberInfiniteTransition(label = "bones")
    val fade by t.animateFloat(1f, 0.45f, infiniteRepeatable(tween(800, easing = FastOutSlowInEasing), RepeatMode.Reverse), label = "fade")
    val bar = MaterialTheme.colorScheme.surfaceContainerHighest
    Column(modifier.fillMaxWidth().graphicsLayer { alpha = fade }.padding(horizontal = 16.dp, vertical = 8.dp)) {
        repeat(count) { i ->
            Row(Modifier.fillMaxWidth().padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                Spacer(Modifier.size(30.dp).clip(RoundedCornerShape(9.dp)).background(bar))
                Spacer(Modifier.width(12.dp))
                Column {
                    Spacer(Modifier.fillMaxWidth(listOf(0.62f, 0.48f, 0.7f, 0.55f)[i % 4]).height(12.dp).clip(RoundedCornerShape(5.dp)).background(bar))
                    Spacer(Modifier.height(7.dp))
                    Spacer(Modifier.fillMaxWidth(listOf(0.4f, 0.75f, 0.52f, 0.84f)[i % 4]).height(9.dp).clip(RoundedCornerShape(4.dp)).background(bar))
                }
            }
        }
    }
}
