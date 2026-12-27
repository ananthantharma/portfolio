package org.ananthan.notes.ui.signin

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import org.ananthan.notes.ui.common.MainButton
import org.ananthan.notes.ui.common.PaintedScene

/** First screen when never signed in: a painted morning, a few calm lines, one button. */
@Composable
fun SignInScreen(onSignIn: () -> Unit, busy: Boolean = false) {
    val c = MaterialTheme.colorScheme
    Column(Modifier.fillMaxSize().background(c.surface)) {
        Box(Modifier.fillMaxWidth().weight(1f)) {
            PaintedScene("welcome-ananthan", Modifier.fillMaxSize())
            Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0.72f to c.surface.copy(alpha = 0f), 1f to c.surface)))
        }
        Column(Modifier.widthIn(max = 520.dp).padding(horizontal = 26.dp).navigationBarsPadding()) {
            Text("Ananthan Notes", style = MaterialTheme.typography.displaySmall)
            Text("Your notes and tasks from ananthan.org, with you wherever you are.", style = MaterialTheme.typography.bodyLarge, color = c.onSurfaceVariant, modifier = Modifier.padding(top = 6.dp, bottom = 18.dp))
            Feature(Icons.Outlined.CloudOff, "Read and write offline; it syncs when you're back")
            Feature(Icons.Outlined.TaskAlt, "Tasks with checklists: type them or just say them")
            Feature(Icons.Outlined.Lock, "The same Google sign-in as the website")
            MainButton(onSignIn, Modifier.fillMaxWidth().padding(top = 24.dp, bottom = 20.dp).height(52.dp), enabled = !busy) {
                if (busy) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp, color = c.outline)
                else Text("Continue with Google", style = MaterialTheme.typography.titleMedium)
            }
        }
    }
}

@Composable
private fun Feature(icon: ImageVector, text: String) {
    Row(Modifier.padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(icon, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(20.dp))
        Text(text, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(start = 13.dp))
    }
}
