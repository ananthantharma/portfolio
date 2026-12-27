package org.ananthan.notes.shots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.unit.dp
import org.ananthan.notes.R
import org.junit.Test

/** The launcher icon as a launcher crops it (it shows the middle 72 of 108), tinted by the phone, and on the starting screen. */
class IconShots : ScreenShots() {
    /** Draws a resource itself, as the phone does, whatever kind of drawable it is. */
    @Composable
    private fun Layer(id: Int, size: Int, tint: Int? = null) {
        val drawable = LocalResources.current.getDrawable(id, null).mutate().apply { tint?.let(::setTint) }
        Box(Modifier.requiredSize(size.dp).drawBehind { drawIntoCanvas { drawable.setBounds(0, 0, this.size.width.toInt(), this.size.height.toInt()); drawable.draw(it.nativeCanvas) } })
    }

    @Composable
    private fun Icon(size: Int, shape: Shape, behind: Color? = null, tint: Int? = null) =
        Box(Modifier.size(size.dp).clip(shape).background(behind ?: Color.Transparent), contentAlignment = Alignment.Center) {
            if (behind == null) Layer(R.drawable.ic_launcher_background, size * 3 / 2)
            Layer(if (tint == null) R.drawable.ic_launcher_foreground else R.drawable.ic_launcher_monochrome, size * 3 / 2, tint)
        }

    @Test fun icon() = shot("icon") {
        val sizes = listOf(160 to CircleShape, 64 to RoundedCornerShape(18.dp), 48 to CircleShape)
        Column(Modifier.background(Color(0xFFDDDDDD)).padding(24.dp), verticalArrangement = Arrangement.spacedBy(20.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(20.dp)) { sizes.forEach { (s, shape) -> Icon(s, shape) } }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(20.dp)) { sizes.forEach { (s, shape) -> Icon(s, shape, Color(0xFFD5E3FF), 0xFF1B3A6B.toInt()) } }
            Row(horizontalArrangement = Arrangement.spacedBy(20.dp)) {
                for (window in listOf(0xFFF3F6F3, 0xFF0E1310)) Box(Modifier.size(170.dp, 300.dp).background(Color(window)), contentAlignment = Alignment.Center) { Icon(107, CircleShape, Color(0xFF2C5F43)) }
            }
        }
    }
}
