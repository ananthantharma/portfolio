package org.ananthan.notes

import android.content.Intent
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch
import org.ananthan.notes.records.RecordKind
import org.ananthan.notes.ui.records.UNSORTED
import org.ananthan.notes.ui.records.newBookmark
import org.ananthan.notes.ui.records.normalise

/** "Share → Bookmarks": saves the shared link to Unsorted at once and closes, like the website's quick save. */
class BookmarkShareActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val container = (application as NotesApp).container
        if (intent?.action != Intent.ACTION_SEND) { finish(); return }
        val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT).orEmpty()
        val body = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString().orEmpty()
        val link = normalise(body) ?: normalise(subject)
        lifecycleScope.launch {
            if (link != null) {
                val title = subject.takeIf { it.isNotBlank() && normalise(it) == null }
                    ?: body.replace(link, "").trim().lines().firstOrNull { it.isNotBlank() }.orEmpty()
                container.records.create(RecordKind.Bookmark, newBookmark(link, title, UNSORTED))
                container.requestSync()
            }
            Toast.makeText(applicationContext, if (link != null) "Saved to Bookmarks" else "No link to save", Toast.LENGTH_SHORT).show()
            finish()
        }
    }
}
