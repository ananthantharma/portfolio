package org.ananthan.notes.tasks

import org.ananthan.notes.ui.tasks.captureScale
import org.junit.Assert.assertEquals
import org.junit.Test

class CaptureScaleTest {
    @Test fun phoneScreenshotShrinksToLongestSide1600() = assertEquals(1600f, 2400 * captureScale(1080, 2400), 0.5f)
    @Test fun smallPictureKeptAsIs() = assertEquals(1f, captureScale(800, 600), 0f)
    @Test fun wideImageUsesWidth() = assertEquals(1600f, 4000 * captureScale(4000, 1000), 0.5f)
    @Test fun brokenSizeKept() = assertEquals(1f, captureScale(0, 0), 0f)
}
