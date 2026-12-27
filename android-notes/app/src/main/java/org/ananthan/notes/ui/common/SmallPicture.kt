package org.ananthan.notes.ui.common

import android.util.LruCache
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.ImageBitmap

/** The small pictures shown lately, up to 24 MB of them. */
private val lately = object : LruCache<String, ImageBitmap>(24 * 1024 * 1024) {
    override fun sizeOf(key: String, value: ImageBitmap) = value.width * value.height * 4
}

/**
 * A row's picture, kept in memory once it has been read: a list that is opened again or scrolled back shows its
 * pictures at once instead of blinking. [key] stands for one picture that never changes; null is no picture.
 */
@Composable
fun smallPicture(key: String?, read: suspend () -> ImageBitmap?): ImageBitmap? {
    var shown by remember(key) { mutableStateOf(key?.let { lately.get(it) }) }
    LaunchedEffect(key) { if (key != null && shown == null) shown = read()?.also { lately.put(key, it) } }
    return shown
}
