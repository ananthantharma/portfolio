package org.ananthan.notes

import android.content.Intent
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.toArgb
import androidx.core.graphics.drawable.toDrawable
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch
import org.ananthan.notes.auth.SessionState
import org.ananthan.notes.auth.isAuthDeepLink
import org.ananthan.notes.ui.AppScreens
import org.ananthan.notes.ui.LocalSignIn
import org.ananthan.notes.ui.NotesNav
import org.ananthan.notes.ui.signin.SignInScreen
import org.ananthan.notes.ui.theme.DarkColors
import org.ananthan.notes.ui.theme.LightColors
import org.ananthan.notes.ui.theme.NotesTheme

class MainActivity : ComponentActivity() {
    private val container get() = (application as NotesApp).container
    private var signingIn by mutableStateOf(false)

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen().setKeepOnScreenCondition { !container.ready.value }
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        handleAuthLink(intent)
        handleShare(intent)
        setContent {
            val appearance by container.appearance.collectAsStateWithLifecycle()
            val dark = appearance.look.dark(isSystemInDarkTheme())
            // Clock and battery stay readable when the app's look isn't the phone's
            LaunchedEffect(dark) {
                val clear = android.graphics.Color.TRANSPARENT
                val bars = if (dark) SystemBarStyle.dark(clear) else SystemBarStyle.light(clear, clear)
                enableEdgeToEdge(bars, bars)
                // Shows for a moment when the keyboard slides away
                window.setBackgroundDrawable((if (dark) DarkColors else LightColors).background.toArgb().toDrawable())
            }
            NotesTheme(dark) {
                val session by container.session.state.collectAsStateWithLifecycle()
                val screens = remember { AppScreens(container) }
                if (session == SessionState.NeverSignedIn) {
                    SignInScreen(onSignIn = ::startSignIn, busy = signingIn)
                } else {
                    CompositionLocalProvider(LocalSignIn provides ::startSignIn) { NotesNav(container, onSignIn = ::startSignIn, extra = screens.extra) }
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        signingIn = false
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleAuthLink(intent)
        handleShare(intent)
    }

    /** Text or a picture shared from another app: open Tasks with it ready to turn into a task. */
    private fun handleShare(intent: Intent?) {
        if (intent?.action != Intent.ACTION_SEND) return
        val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT).orEmpty()
        val body = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString().orEmpty()
        val text = listOf(subject, body).filter { it.isNotBlank() }.joinToString("\n\n")
        @Suppress("DEPRECATION")
        val stream: android.net.Uri? = if (android.os.Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_STREAM, android.net.Uri::class.java)
            else intent.getParcelableExtra(Intent.EXTRA_STREAM)
        setIntent(Intent(intent).setAction(Intent.ACTION_MAIN))
        lifecycleScope.launch {
            // Read the picture now, while this app is allowed to
            val image = if (stream != null && intent.type?.startsWith("image/") == true) org.ananthan.notes.ui.tasks.readPicture(this@MainActivity, stream) else null
            if (text.isBlank() && image == null) {
                Toast.makeText(this@MainActivity, "Nothing to make a task from.", Toast.LENGTH_SHORT).show(); return@launch
            }
            container.shared.value = org.ananthan.notes.ui.tasks.SharedCapture(text, image)
        }
    }

    /** Opens the website's Google sign-in in a browser tab; it comes back via ananthannotes://auth. */
    private fun startSignIn() {
        signingIn = true
        lifecycleScope.launch {
            val url = container.signIn.startUrl()
            runCatching { CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(this@MainActivity, url) }
                .onFailure { startActivity(Intent(Intent.ACTION_VIEW, url)) }
        }
    }

    /** Finishes Google sign-in when the website sends the browser back with a one-time code. */
    private fun handleAuthLink(intent: Intent?) {
        val uri = intent?.data
        if (!isAuthDeepLink(uri)) return
        setIntent(Intent(intent).setData(null))
        signingIn = true
        lifecycleScope.launch {
            val result = container.signIn.complete(uri!!)
            signingIn = false
            if (result.isFailure) {
                Toast.makeText(this@MainActivity, "Sign-in didn't finish. Please try again.", Toast.LENGTH_LONG).show()
            } else {
                container.requestSync()
            }
        }
    }
}
