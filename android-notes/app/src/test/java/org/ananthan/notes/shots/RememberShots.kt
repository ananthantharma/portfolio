package org.ananthan.notes.shots

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Shader
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Scaffold
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import org.ananthan.notes.remember.ParkedItem
import org.ananthan.notes.ui.common.BottomBar
import org.ananthan.notes.ui.common.Tab
import org.ananthan.notes.ui.remember.RememberActions
import org.ananthan.notes.ui.remember.RememberScreen
import org.ananthan.notes.ui.remember.RememberUi
import org.junit.Test
import java.io.File
import java.nio.file.Files

class RememberShots : ScreenShots() {
    private fun photo(c1: Int, c2: Int): String {
        val bmp = Bitmap.createBitmap(600, 450, Bitmap.Config.ARGB_8888)
        Canvas(bmp).drawPaint(Paint().apply { shader = LinearGradient(0f, 0f, 600f, 450f, c1, c2, Shader.TileMode.CLAMP) })
        val f = Files.createTempFile("shot", ".jpg").toFile()
        f.outputStream().use { bmp.compress(Bitmap.CompressFormat.JPEG, 90, it) }
        return f.path
    }

    private val now = System.currentTimeMillis()
    private val items by lazy {
        listOf(
            ParkedItem("1", "Parking ticket — pay by Friday", photo(0xFF7D9B70.toInt(), 0xFFE8D9C4.toInt()), now - 4 * 60_000),
            ParkedItem("2", "Ask Priya about the vendor shortlist", null, now - 2 * 3_600_000, serverId = "s2"),
            ParkedItem("3", "", photo(0xFFB4552D.toInt(), 0xFFF3E3D6.toInt()), now - 26 * 3_600_000, serverId = "s3"),
            ParkedItem("4", "Contract to read before Monday", null, now - 3 * 86_400_000, serverId = "s4",
                files = """[{"id":"f1","name":"MSA-draft-v3.pdf","mime":"application/pdf","size":120400}]"""),
            ParkedItem("5", "Idea: weekly review on Sunday evenings — 20 minutes, inbox to zero, plan the week", null, now - 5 * 86_400_000, serverId = "s5"),
        )
    }

    @Test fun list() = shot("remember") { Bar { RememberScreen(RememberUi(items), RememberActions()) } }
    @Test fun adding() = shot("remember-add") { Bar { RememberScreen(RememberUi(items.take(3)), RememberActions(), startOpen = true) } }
    @Test fun empty() = shot("remember-empty") { Bar { RememberScreen(RememberUi(), RememberActions()) } }
    @Test fun dark() = shot("remember-dark", dark = true) { Bar { RememberScreen(RememberUi(items), RememberActions()) } }

    @androidx.compose.runtime.Composable
    private fun Bar(content: @androidx.compose.runtime.Composable () -> Unit) {
        Scaffold(bottomBar = { BottomBar(Tab.Remember, mapOf(Tab.Remember to 5)) {} }) { p ->
            Box(Modifier.fillMaxSize().then(Modifier.padding(p))) { content() }
        }
    }
}
