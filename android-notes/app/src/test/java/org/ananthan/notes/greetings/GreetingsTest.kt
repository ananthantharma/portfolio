package org.ananthan.notes.greetings

import org.ananthan.notes.data.FakeGreetings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

class GreetingsTest {
    private val today = LocalDate.parse("2026-12-25")
    private fun d(s: String) = LocalDate.parse(s)

    @Test fun birthdaysComeRoundTodayIncluded() {
        assertEquals(today, GreetingPerson(month = 12, day = 25).nextBirthday(today))
        assertEquals(d("2027-12-24"), GreetingPerson(month = 12, day = 24).nextBirthday(today))
        assertNull(GreetingPerson().nextBirthday(today))
    }

    @Test fun aLeapDayBirthdayIsFeb28InOrdinaryYears() {
        assertEquals(d("2027-02-28"), GreetingPerson(month = 2, day = 29).nextBirthday(today))
        assertEquals(d("2028-02-29"), GreetingPerson(month = 2, day = 29).nextBirthday(d("2027-03-01")))
    }

    @Test fun onlyRepeatingHolidaysComeBack() {
        assertEquals(d("2027-01-01"), GreetingHoliday(date = "2026-01-01", repeats = true).next(today))
        assertNull(GreetingHoliday(date = "2026-11-08").next(today))
        assertEquals(today, GreetingHoliday(date = "2026-12-25").next(today))
    }

    @Test fun holidaysNeverApplyToAChildOrSomeoneRemoved() {
        val h = GreetingHoliday("h1")
        val p = GreetingPerson(holidays = listOf("h1"))
        assertTrue(p.gets(h)); assertFalse(p.copy(isChild = true).gets(h)); assertFalse(p.copy(removed = true).gets(h))
    }

    @Test fun comingUpCountsOneMessagePerContactAndSkipsWhoGetsNone() {
        assertEquals(listOf(
            ComingUp(d("2026-12-27"), listOf("Meera", "Little Tara"), 1), // same contact: one message
            ComingUp(d("2027-01-01"), listOf("New Year"), 2),
            ComingUp(d("2027-03-09"), listOf("Arun Example"), 1),
        ), comingUp(FakeGreetings.SAMPLE))
    }
}
