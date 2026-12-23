package org.ananthan.notes.shots

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.ananthan.notes.api.DraftTask
import org.ananthan.notes.api.PageFileDto
import org.ananthan.notes.files.PendingUpload
import org.ananthan.notes.ui.files.FileItem
import org.ananthan.notes.ui.files.FilesList
import org.ananthan.notes.ui.page.PageActions
import org.ananthan.notes.ui.page.PageFilesBody
import org.ananthan.notes.ui.page.PageStatus
import org.ananthan.notes.ui.page.PageUi
import org.ananthan.notes.ui.tasks.CaptureBody
import org.ananthan.notes.ui.tasks.CapturedImage
import org.ananthan.notes.ui.tasks.Review
import org.junit.Test
import java.io.ByteArrayOutputStream

class CaptureShots : ScreenShots() {
    private fun picture(): CapturedImage {
        val bmp = Bitmap.createBitmap(540, 1000, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp); c.drawColor(0xFFFFFFFF.toInt())
        val p = Paint().apply { textSize = 34f; color = 0xFF333333.toInt() }
        listOf("From: Sarah Lee", "Subject: Revised SOW", "", "Hi Ananthan,", "I'll send the revised", "SOW by Thursday.").forEachIndexed { i, t -> c.drawText(t, 30f, 80f + i * 54, p) }
        val out = ByteArrayOutputStream(); bmp.compress(Bitmap.CompressFormat.JPEG, 90, out)
        return CapturedImage(out.toByteArray(), "image/jpeg", "Screenshot.jpg")
    }
    private val noop2: (Int, DraftTask) -> Unit = { _, _ -> }

    @Test fun captureInput() = shot("capture-input") {
        Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).padding(22.dp)) {
            CaptureBody(false, null, "Hi Ananthan,\nCould you review the Q3 vendor invoice and approve it by Friday?\nThanks, Priya", picture(),
                { _, _ -> }, {}, noop2, {}, {}, {})
        }
    }
    @Test fun captureReview() = shot("capture-review") {
        Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).padding(22.dp)) {
            CaptureBody(false, Review("", listOf(DraftTask("Follow Up: Sarah to send the revised SOW", "Sarah promised the revised SOW by Thursday. Check pricing matches the quote.",
                "High", "2026-12-24", listOf("Receive revised SOW", "Check pricing"))), true, image = picture(), attachImage = true),
                "", null, { _, _ -> }, {}, noop2, {}, {}, {})
        }
    }
    @Test fun files() = shot("files") {
        Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).padding(22.dp)) {
            Text("FILES", style = MaterialTheme.typography.labelSmall, modifier = Modifier.padding(bottom = 8.dp))
            FilesList(listOf(
                FileItem("A1", "Signed contract.pdf", "application/pdf", 482_000, "https://drive.google.com/file/d/x/view"),
                FileItem("A2", "Budget 2027.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", 61_000, "https://drive.google.com/file/d/y/view"),
            ), listOf(
                PendingUpload("U1", "task", "T1", "/x", "Screenshot.jpg", "image/jpeg", 310_000, 1),
                PendingUpload("U2", "task", "T1", "/y", "Meeting notes.docx", "application/msword", 22_000, 2, failed = true,
                    error = "Google Drive isn't connected. Sign out, sign in with Google again, then retry."),
            ), {}, {}, {})
        }
    }
    @Test fun pageFiles() = shot("page-files", dark = true) {
        Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).padding(top = 22.dp)) {
            PageFilesBody(PageUi(PageStatus.Ready, files = listOf(PageFileDto("N1", "Vendor proposal.pdf", "application/pdf", 1_400_000, "drive", "F", "https://drive.google.com/file/d/F/view"))),
                PageActions({}, {}, null, {}, {}, {}, { _, _ -> }), {})
        }
    }
}
