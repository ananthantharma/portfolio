package org.ananthan.notes.invoices

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.ananthan.notes.api.ApiException
import org.ananthan.notes.api.DriveFolder
import org.ananthan.notes.data.FakeFiles
import org.ananthan.notes.data.FakeInvoices
import org.ananthan.notes.data.FakeTasks
import org.ananthan.notes.ui.invoices.InvoicesViewModel
import org.ananthan.notes.ui.invoices.Upload
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.nio.file.Files
import java.time.LocalDateTime

@OptIn(ExperimentalCoroutinesApi::class)
class InvoicesViewModelTest {
    private val dispatcher = StandardTestDispatcher()
    private lateinit var remote: FakeInvoices
    private lateinit var files: FakeFiles
    private lateinit var repo: InvoicesRepository
    private val dir = Files.createTempDirectory("invoices").toFile()
    private val photo = ByteArray(10) { it.toByte() }

    @Before fun setUp() {
        Dispatchers.setMain(dispatcher)
        remote = FakeInvoices()
        files = FakeFiles(FakeTasks())
        repo = InvoicesRepository(dir, remote, files, dispatcher, pieceSize = 4)
    }
    @After fun tearDown() = Dispatchers.resetMain()

    private fun vm() = InvoicesViewModel(repo) { LocalDateTime.of(2026, 12, 25, 14, 5) }

    @Test fun theListLoadsThirtyAtATimeWithTotals() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        val ui = vm.state.value
        assertFalse(ui.loading)
        assertEquals(30, ui.items.size); assertEquals(45, ui.total); assertEquals(30, ui.next)
        assertEquals(45, ui.summary!!.total.count)
        vm.loadMore(); advanceUntilIdle()
        assertEquals(45, vm.state.value.items.size); assertNull(vm.state.value.next)
        vm.loadMore(); advanceUntilIdle()
        assertEquals(2, remote.pageCalls.size) // nothing left to ask for
    }

    @Test fun openingAgainShowsTheLastListAtOnceThenTheFreshOne() = runTest(dispatcher) {
        vm(); advanceUntilIdle()
        remote.invoices[0] = remote.invoices[0].copy(vendorName = "Changed since")
        val again = vm()
        assertEquals("Vendor 0", again.state.value.items.first().vendorName) // from the phone, before any request
        assertEquals(45, again.state.value.summary!!.total.count)
        advanceUntilIdle()
        assertEquals("Changed since", again.state.value.items.first().vendorName)
    }

    @Test fun aYearShowsThatYearAndGoingBackLoadsNothingAgain() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        vm.setYear("2025"); advanceUntilIdle()
        assertEquals(15, vm.state.value.total)
        assertEquals(15, vm.state.value.summary!!.total.count)
        assertTrue(vm.state.value.items.all { it.date!!.startsWith("2025") })
        val calls = remote.pageCalls.size to remote.summaryCalls.size
        vm.setYear(null); advanceUntilIdle()
        vm.setYear("2025"); advanceUntilIdle()
        assertEquals(calls, remote.pageCalls.size to remote.summaryCalls.size)
        assertEquals(15, vm.state.value.items.size)
    }

    @Test fun searchWaitsUntilTypingStops() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        val before = remote.pageCalls.size
        vm.setQuery("map"); advanceTimeBy(100)
        vm.setQuery("maple"); advanceTimeBy(100)
        assertEquals(before, remote.pageCalls.size)
        advanceUntilIdle()
        assertEquals(listOf(Triple<String?, String?, Int>(null, "maple", 0)), remote.pageCalls.drop(before))
        assertEquals(listOf("Maple Hydro"), vm.state.value.items.map { it.vendorName })
    }

    @Test fun aPictureIsReadWhileItGoesToGoogleDriveThenSaved() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        val summaries = remote.summaryCalls.size
        vm.addPicture(photo, "image/jpeg", scanJpeg = byteArrayOf(5), thumbJpeg = byteArrayOf(6))
        assertTrue(vm.state.value.draft!!.reading)
        advanceUntilIdle()
        val d = vm.state.value.draft!!
        assertFalse(d.reading)
        assertEquals("Riverside Hardware", d.fields.vendorName); assertEquals("48.60", d.fields.amount)
        assertArrayEquals(byteArrayOf(5), remote.scans.single())
        assertTrue(d.upload is Upload.Done)
        assertEquals("Invoice 2026-12-25 14.05.jpg" to DriveFolder.Invoices, files.starts.single())
        assertArrayEquals(photo, files.drive.values.single()) // the whole original, in pieces
        vm.saveDraft(); advanceUntilIdle()
        val (fields, thumb, drive) = remote.added.single()
        assertEquals("Riverside Hardware", fields.vendorName)
        assertArrayEquals(byteArrayOf(6), thumb)
        assertEquals(files.drive.keys.single(), drive!!.id)
        val ui = vm.state.value
        assertNull(ui.draft)
        assertEquals("Riverside Hardware", ui.items.first().vendorName); assertEquals(46, ui.total)
        assertTrue(remote.summaryCalls.size > summaries)
        assertEquals("Invoice saved. The picture is in Google Drive.", ui.message)
    }

    @Test fun whatYouTypeWhileGeminiReadsIsKept() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        vm.addPicture(photo, "image/jpeg", byteArrayOf(5), null)
        vm.editDraft(InvoiceFields(vendorName = "My own name"))
        advanceUntilIdle()
        val f = vm.state.value.draft!!.fields
        assertEquals("My own name", f.vendorName); assertEquals("48.60", f.amount)
    }

    @Test fun withoutGoogleDriveItCanBeSavedWithoutThePicture() = runTest(dispatcher) {
        files.driveOff = true
        val vm = vm(); advanceUntilIdle()
        vm.addPicture(photo, "image/jpeg", byteArrayOf(5), byteArrayOf(6)); advanceUntilIdle()
        val failed = vm.state.value.draft!!.upload
        assertTrue(failed is Upload.Failed)
        assertTrue((failed as Upload.Failed).message.contains("Google Drive"))
        vm.saveDraft(); advanceUntilIdle()
        assertTrue(remote.added.isEmpty()); assertNotNull(vm.state.value.draft)
        vm.saveDraft(withoutPicture = true); advanceUntilIdle()
        assertNull(remote.added.single().third)
        assertNull(vm.state.value.draft)
    }

    @Test fun aFailedUploadCanBeTriedAgain() = runTest(dispatcher) {
        files.driveOff = true
        val vm = vm(); advanceUntilIdle()
        vm.addPicture(photo, "image/jpeg", byteArrayOf(5), null); advanceUntilIdle()
        files.driveOff = false
        vm.retryUpload(); advanceUntilIdle()
        assertTrue(vm.state.value.draft!!.upload is Upload.Done)
    }

    @Test fun whenGeminiCantReadItYouTypeItIn() = runTest(dispatcher) {
        remote.scanFails = ApiException(422, "Couldn’t read that invoice. Try a clearer picture.")
        val vm = vm(); advanceUntilIdle()
        vm.addPicture(photo, "image/jpeg", byteArrayOf(5), null); advanceUntilIdle()
        assertEquals("Couldn’t read that invoice. Try a clearer picture.", vm.state.value.draft!!.readError)
        vm.editDraft(InvoiceFields(vendorName = "Typed", amount = "12"))
        vm.saveDraft(); advanceUntilIdle()
        assertEquals("Typed", remote.added.single().first.vendorName)
    }

    @Test fun typingOneInByHandNeedsNoPicture() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        vm.startManual()
        vm.editDraft(InvoiceFields(vendorName = "Corner Cafe", amount = "8.50"))
        vm.saveDraft(); advanceUntilIdle()
        val (fields, thumb, drive) = remote.added.single()
        assertEquals("Corner Cafe", fields.vendorName); assertNull(thumb); assertNull(drive)
        assertTrue(files.starts.isEmpty())
        assertEquals("Invoice saved.", vm.state.value.message)
    }

    @Test fun startingAnotherLeavesNothingOfTheFirstBehind() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        remote.holdScan = CompletableDeferred(); files.holdPiece = CompletableDeferred()
        vm.addPicture(photo, "image/jpeg", byteArrayOf(5), null); advanceUntilIdle()
        assertTrue(vm.state.value.draft!!.reading)
        vm.startManual()
        vm.editDraft(InvoiceFields(vendorName = "Corner Cafe"))
        advanceUntilIdle()
        val d = vm.state.value.draft!!
        assertEquals("Corner Cafe", d.fields.vendorName)
        assertNull(d.readError); assertEquals(Upload.None, d.upload); assertNull(d.error)
    }

    @Test fun anInvoiceBegunWhileTheLastOneIsBeingSavedStays() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        val held = CompletableDeferred<Unit>()
        remote.holdAdd = held
        vm.startManual(); vm.editDraft(InvoiceFields(vendorName = "First", amount = "5"))
        vm.saveDraft(); advanceUntilIdle()
        vm.startManual(); vm.editDraft(InvoiceFields(vendorName = "Second"))
        held.complete(Unit); advanceUntilIdle()
        assertEquals("First", remote.added.single().first.vendorName)
        assertEquals("First", vm.state.value.items.first().vendorName)
        assertEquals("Second", vm.state.value.draft?.fields?.vendorName)
        assertFalse(vm.state.value.draft!!.saving)
    }

    @Test fun amountsStandInTheFormAsMoneyWithoutFloatingRests() {
        fun form(amount: Double?, tax: Double?) = InvoiceDto("x", amount = amount, tax = tax).fields().let { it.amount to it.tax }
        assertEquals("48.60" to "6.32", form(48.6, 48.6 * 0.13)) // 6.3180000000000005
        assertEquals("1200" to "0", form(1200.0, 0.0))
        assertEquals("" to "", form(null, null))
        assertEquals("0.10" to "1234567.89", form(0.1, 1234567.89))
    }

    @Test fun editingAndDeletingUpdateTheList() = runTest(dispatcher) {
        val vm = vm(); advanceUntilIdle()
        vm.save("i1", InvoiceFields(vendorName = "Renamed", amount = "99", status = "Paid")); advanceUntilIdle()
        assertEquals("Renamed", vm.state.value.items.first { it.id == "i1" }.vendorName)
        vm.delete("i1"); advanceUntilIdle()
        assertTrue(vm.state.value.items.none { it.id == "i1" }); assertEquals(44, vm.state.value.total)
        assertEquals("Invoice deleted.", vm.state.value.message)
    }

    @Test fun previewsAreKeptOnThePhone() = runTest(dispatcher) {
        val inv = remote.invoices[0]
        assertArrayEquals(byteArrayOf(1, 2), repo.thumb(inv))
        assertArrayEquals(byteArrayOf(1, 2), repo.thumb(inv))
        assertEquals(1, remote.thumbCalls)
        assertNull(repo.thumb(remote.invoices[1])) // has none
        assertEquals(1, remote.thumbCalls)
    }

    @Test fun withoutInvoiceAccessItSaysWhy() = runTest(dispatcher) {
        remote.forbidden = true
        val vm = vm(); advanceUntilIdle()
        assertEquals("You do not have access to this feature.", vm.state.value.error)
        assertFalse(vm.state.value.loading)
    }
}
