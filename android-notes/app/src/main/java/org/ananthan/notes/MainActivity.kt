package org.ananthan.notes

import android.content.Intent
import android.os.Bundle
import android.widget.Toast
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch
import org.ananthan.notes.auth.isAuthDeepLink
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import org.ananthan.notes.ui.theme.NotesTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        handleAuthLink(intent)
        setContent {
            NotesTheme {
                Surface(Modifier.fillMaxSize()) {
                    Box(contentAlignment = Alignment.Center) {
                        Text("Ananthan Notes", style = MaterialTheme.typography.headlineMedium)
                    }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleAuthLink(intent)
    }

    /** Finishes Google sign-in when the website sends the browser back with a one-time code. */
    private fun handleAuthLink(intent: Intent?) {
        val uri = intent?.data
        if (!isAuthDeepLink(uri)) return
        setIntent(Intent(intent).setData(null))
        val container = (application as NotesApp).container
        lifecycleScope.launch {
            val result = container.signIn.complete(uri!!)
            if (result.isFailure) {
                Toast.makeText(this@MainActivity, "Sign-in didn't finish. Please try again.", Toast.LENGTH_LONG).show()
            }
        }
    }
}
