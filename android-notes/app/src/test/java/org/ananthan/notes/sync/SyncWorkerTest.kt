package org.ananthan.notes.sync

import androidx.work.ListenableWorker.Result
import org.junit.Assert.assertEquals
import org.junit.Test

class SyncWorkerTest {
    @Test
    fun offlineRetriesLater() = assertEquals(Result.retry(), SyncWorker.resultFor(SyncReport(offline = true)))

    @Test
    fun signedOutWaitsForSignIn() = assertEquals(Result.success(), SyncWorker.resultFor(SyncReport(authExpired = true)))

    @Test
    fun doneOrRefusedItemsFinish() {
        assertEquals(Result.success(), SyncWorker.resultFor(SyncReport(pushed = 2)))
        assertEquals(Result.success(), SyncWorker.resultFor(SyncReport(failed = 1)))
    }

    @Test
    fun phoneCopyMessage() {
        assertEquals(null, SyncWorker.phoneCopyMessage(emptyList()))
        assertEquals("“Plan (phone copy)” was saved as a separate note because the original changed on the website.",
            SyncWorker.phoneCopyMessage(listOf("Plan (phone copy)")))
        assertEquals("2 notes were saved as phone copies because the originals changed on the website.",
            SyncWorker.phoneCopyMessage(listOf("a", "b")))
    }
}
