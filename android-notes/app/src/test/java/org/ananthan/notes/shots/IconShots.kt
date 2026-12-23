package org.ananthan.notes.shots

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import org.ananthan.notes.R
import org.junit.Test

/** The launcher icon's two layers, cropped as a launcher would (it shows the middle 72 of 108). */
class IconShots : ScreenShots() {
    @Test fun icon() = shot("icon") {
        Row(Modifier.background(Color(0xFFDDDDDD)).padding(24.dp), verticalAlignment = Alignment.CenterVertically) {
            for ((size, shape) in listOf(160 to CircleShape, 64 to RoundedCornerShape(18.dp), 48 to CircleShape)) {
                Box(Modifier.padding(end = 20.dp).size(size.dp).clip(shape), contentAlignment = Alignment.Center) {
                    val full = (size * 1.5f).dp
                    Image(painterResource(R.drawable.ic_launcher_background), null, Modifier.requiredSize(full))
                    Image(painterResource(R.drawable.ic_launcher_foreground), null, Modifier.requiredSize(full))
                }
            }
        }
    }
}
