package org.ananthan.notes

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** "Share → Remember": parks the text or picture at once and closes, so you stay in the app you shared from. */
class RememberShareActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val container = (application as NotesApp).container
        val intent = intent
        if (intent?.action != Intent.ACTION_SEND) { finish(); return }
        val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT).orEmpty()
        val body = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString().orEmpty()
        val text = listOf(subject, body).filter { it.isNotBlank() }.distinct().joinToString("\n\n")
        @Suppress("DEPRECATION")
        val stream: Uri? = if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java) else intent.getParcelableExtra(Intent.EXTRA_STREAM)
        lifecycleScope.launch {
            // Read the picture now, while this app is allowed to
            val bytes = if (stream != null && intent.type?.startsWith("image/") == true)
                withContext(Dispatchers.IO) { runCatching { contentResolver.openInputStream(stream)?.use { it.readBytes() } }.getOrNull() } else null
            val parked = when {
                bytes != null -> container.remember.addPicture(bytes, text)
                text.isNotBlank() -> container.remember.addNote(text)
                else -> null
            }
            if (parked != null) container.requestSync()
            Toast.makeText(applicationContext, if (parked != null) "Parked in Remember" else "Nothing to park", Toast.LENGTH_SHORT).show()
            finish()
        }
    }
}
