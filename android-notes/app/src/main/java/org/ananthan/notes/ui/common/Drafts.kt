package org.ananthan.notes.ui.common

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue

/**
 * What was typed into the sheets of a screen and isn't saved yet, by the thing each is about ("" for
 * something new): a sheet swiped away by accident opens again with it. Set it to null once it is saved
 * or thrown away. [T] has to be something Android can put away (a map, or a java.io.Serializable).
 */
class Drafts<T : Any>(start: Map<String, T> = emptyMap()) {
    var all by mutableStateOf(start)
        private set

    operator fun get(id: String): T? = all[id]
    operator fun set(id: String, typed: T?) { all = if (typed == null) all - id else all + (id to typed) }
}

@Composable
fun <T : Any> rememberDrafts(): Drafts<T> = rememberSaveable(saver = Saver<Drafts<T>, Map<String, T>>({ it.all }, { Drafts(it) })) { Drafts() }
