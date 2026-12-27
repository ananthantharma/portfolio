package org.ananthan.notes.ui.settings

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Logout
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material.icons.outlined.CloudDone
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.CloudUpload
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.Public
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import org.ananthan.notes.data.SyncProblem
import org.ananthan.notes.ui.common.Frame
import org.ananthan.notes.ui.common.FrameTop
import org.ananthan.notes.ui.common.ListRow
import org.ananthan.notes.ui.common.MainButton
import org.ananthan.notes.ui.common.Say
import org.ananthan.notes.ui.common.SectionLabel
import org.ananthan.notes.ui.common.Segments
import org.ananthan.notes.ui.common.SoftButton
import org.ananthan.notes.ui.common.Tile

data class SettingsUi(
    val account: String? = null,
    val signedIn: Boolean = true,
    /** Changes on this phone, and files, that the website doesn't have yet. */
    val changes: Int = 0,
    val files: Int = 0,
    val online: Boolean = true,
    val syncing: Boolean = false,
    /** What came of the last sync you asked for. */
    val result: String? = null,
    val problems: List<SyncProblem> = emptyList(),
    val appearance: Appearance = Appearance(),
    val version: String = "",
)

data class SettingsActions(
    val onBack: () -> Unit = {},
    val onSignIn: () -> Unit = {},
    val onSync: () -> Unit = {},
    val onOpenPage: (String) -> Unit = {},
    val onLook: (Look) -> Unit = {},
    val onSize: (NoteSize) -> Unit = {},
    val onWebsite: () -> Unit = {},
    val onSignOut: () -> Unit = {},
)

/** "3 changes and 1 file waiting", or that nothing is. */
fun standsAt(changes: Int, files: Int): String {
    val parts = listOfNotNull(
        changes.takeIf { it > 0 }?.let { if (it == 1) "1 change" else "$it changes" },
        files.takeIf { it > 0 }?.let { if (it == 1) "1 file" else "$it files" },
    )
    return if (parts.isEmpty()) "Everything is on the website" else parts.joinToString(" and ") + " waiting"
}

/** What came of a sync you asked for: whether it [reached] the website, and what is still [waiting]. */
fun cameOfSync(reached: Boolean, waiting: Int): String = when {
    !reached -> "Couldn't reach the website. It tries again by itself."
    waiting > 0 -> "Not everything went through. It tries again by itself."
    else -> "Synced just now."
}

@Composable
fun SettingsScreen(ui: SettingsUi, a: SettingsActions) {
    val c = MaterialTheme.colorScheme
    var leaving by remember { mutableStateOf(false) }
    Frame(top = { FrameTop("Settings", onBack = a.onBack) }) { bottom ->
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(top = 10.dp, bottom = bottom + 24.dp)) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                Tile(ui.account ?: "Ananthan", size = 42.dp, round = true, color = c.primary)
                Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                    Text(ui.account ?: "Your account", style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.MiddleEllipsis)
                    Text(if (ui.signedIn) "Signed in with Google" else "Signed out. Your notes are still on this phone.", style = MaterialTheme.typography.bodySmall, color = if (ui.signedIn) c.onSurfaceVariant else c.error)
                }
                if (!ui.signedIn) MainButton(a.onSignIn) { Say("Sign in") }
            }

            SectionLabel("Sync")
            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(if (!ui.online) Icons.Outlined.CloudOff else if (ui.changes + ui.files > 0) Icons.Outlined.CloudUpload else Icons.Outlined.CloudDone, null, Modifier.size(22.dp), tint = c.primary)
                Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                    Text(standsAt(ui.changes, ui.files), style = MaterialTheme.typography.titleMedium)
                    Text(when {
                        !ui.online -> "You're offline. It goes by itself once you're connected."
                        ui.syncing -> "Syncing…"
                        else -> ui.result ?: "Goes by itself whenever you're online."
                    }, style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant)
                }
                if (ui.syncing && ui.online) CircularProgressIndicator(Modifier.padding(12.dp).size(18.dp), strokeWidth = 2.dp)
                else SoftButton(a.onSync, enabled = ui.online && ui.signedIn) { Say("Sync now") }
            }
            ui.problems.forEach { p ->
                ListRow(p.title.ifBlank { "Untitled" }, line = p.error, lineColor = c.error, lead = { Icon(Icons.Outlined.ErrorOutline, null, Modifier.size(20.dp), tint = c.error) }, onClick = { a.onOpenPage(p.id) })
            }

            SectionLabel("Look")
            Segments(Look.entries, ui.appearance.look, a.onLook, Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp)) { it.label }

            SectionLabel("Words in notes")
            Segments(NoteSize.entries, ui.appearance.size, a.onSize, Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp)) { it.label }
            Text("This is how large a note reads.", style = MaterialTheme.typography.bodyLarge.let { it.copy(fontSize = it.fontSize * ui.appearance.size.zoom / 100f, lineHeight = it.lineHeight * ui.appearance.size.zoom / 100f) },
                color = c.onSurfaceVariant, modifier = Modifier.padding(horizontal = 18.dp, vertical = 8.dp))

            SectionLabel("About")
            ListRow("Open ananthan.org", lead = { Icon(Icons.Outlined.Public, null, Modifier.size(20.dp), tint = c.onSurfaceVariant) }, onClick = a.onWebsite,
                end = { Icon(Icons.AutoMirrored.Outlined.OpenInNew, null, Modifier.size(16.dp), tint = c.outline) })
            ListRow("Version ${ui.version}", lead = { Icon(Icons.Outlined.Info, null, Modifier.size(20.dp), tint = c.onSurfaceVariant) })
            ListRow("Sign out and clear this phone", lead = { Icon(Icons.AutoMirrored.Outlined.Logout, null, Modifier.size(20.dp), tint = c.error) }, onClick = { leaving = true })
        }
    }
    if (leaving) AlertDialog(onDismissRequest = { leaving = false },
        title = { Text("Sign out and clear this phone?") },
        text = {
            Column {
                val waiting = ui.changes + ui.files
                if (waiting > 0) Text("${standsAt(ui.changes, ui.files).replaceFirstChar { it.uppercase() }}: they aren't on the website yet and would be lost. Sync first to keep them.", color = c.error, modifier = Modifier.padding(bottom = 8.dp))
                Text("The app closes and forgets everything it keeps on this phone. What's on ananthan.org stays there.")
            }
        },
        confirmButton = { TextButton(onClick = { leaving = false; a.onSignOut() }, colors = ButtonDefaults.textButtonColors(contentColor = c.error)) { Text("Sign out") } },
        dismissButton = { TextButton(onClick = { leaving = false }) { Text("Stay") } })
}
