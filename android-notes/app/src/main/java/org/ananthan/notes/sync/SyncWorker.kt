package org.ananthan.notes.sync

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import org.ananthan.notes.NotesApp
import org.ananthan.notes.R
import java.util.concurrent.TimeUnit

/** Runs [SyncEngine] in the background whenever there is a connection. */
class SyncWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val container = (applicationContext as NotesApp).container
        val report = container.sync.syncAll()
        val tasks = container.taskSync.syncAll() // after notes, so links to new pages have their website ids
        val files = container.attachments.syncAll() // after both, so files on new tasks and pages know where to go
        val parked = container.remember.sync()
        val contacts = container.records.sync(org.ananthan.notes.records.RecordKind.Contact, container.api.contacts)
        val bookmarks = container.records.sync(org.ananthan.notes.records.RecordKind.Bookmark, container.api.bookmarks)
        val whole = report.copy(offline = report.offline || tasks.offline || files.offline || parked.offline || contacts.offline || bookmarks.offline)
        container.syncEvents.tryEmit(whole)
        phoneCopyMessage(report.phoneCopies)?.let { notify(applicationContext, it) }
        return resultFor(whole)
    }

    companion object {
        private const val WORK = "notes-sync"
        private const val CHANNEL = "sync"

        /** Ask for a sync now (or as soon as there is a connection). Runs after any sync already going. */
        fun request(context: Context) {
            val work = OneTimeWorkRequestBuilder<SyncWorker>()
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(WORK, ExistingWorkPolicy.APPEND_OR_REPLACE, work)
        }

        fun resultFor(report: SyncReport): Result = if (report.offline) Result.retry() else Result.success()

        fun phoneCopyMessage(titles: List<String>): String? = when (titles.size) {
            0 -> null
            1 -> "“${titles[0]}” was saved as a separate note because the original changed on the website."
            else -> "${titles.size} notes were saved as phone copies because the originals changed on the website."
        }

        private fun notify(context: Context, text: String) {
            if (Build.VERSION.SDK_INT >= 33 &&
                ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
            ) return
            val nm = context.getSystemService(NotificationManager::class.java)
            if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(NotificationChannel(CHANNEL, "Sync", NotificationManager.IMPORTANCE_DEFAULT))
            val n = NotificationCompat.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_note)
                .setContentTitle("Phone copy saved")
                .setContentText(text)
                .setStyle(NotificationCompat.BigTextStyle().bigText(text))
                .setAutoCancel(true)
                .build()
            NotificationManagerCompat.from(context).notify(text.hashCode(), n)
        }
    }
}
