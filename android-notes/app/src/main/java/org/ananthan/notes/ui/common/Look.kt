package org.ananthan.notes.ui.common

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.MenuBook
import androidx.compose.material.icons.rounded.Book
import androidx.compose.material.icons.rounded.Business
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.Code
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Lightbulb
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.School
import androidx.compose.material.icons.rounded.ShoppingCart
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.Storefront
import androidx.compose.material.icons.rounded.Work
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/** "#4f46e5" → Color; null for missing, black placeholders or junk. */
fun parseHexColor(hex: String?): Color? {
    val h = hex?.trim()?.removePrefix("#") ?: return null
    val argb = when (h.length) {
        6 -> h.toLongOrNull(16)?.or(0xFF000000)
        8 -> h.toLongOrNull(16)
        3 -> h.map { "$it$it" }.joinToString("").toLongOrNull(16)?.or(0xFF000000)
        else -> null
    } ?: return null
    val c = Color(argb.toInt())
    return if (c == Color.Black || c == Color.White) null else c
}

/** A stable, pleasant accent for items without their own colour. */
fun accentFor(key: String): Color = palette[Math.floorMod(key.hashCode(), palette.size)]

private val palette = listOf(
    Color(0xFF6366F1), Color(0xFF0EA5E9), Color(0xFF10B981), Color(0xFFF59E0B),
    Color(0xFFEC4899), Color(0xFF8B5CF6), Color(0xFF14B8A6), Color(0xFFF97316),
)

/** Website icon names (Lucide) mapped to the closest Material icon. */
fun iconFor(name: String?): ImageVector = when (name?.lowercase()?.replace("-", "")) {
    "briefcase", "work" -> Icons.Rounded.Work
    "building", "building2", "business" -> Icons.Rounded.Business
    "store", "shop", "storefront" -> Icons.Rounded.Storefront
    "calendar", "calendardays" -> Icons.Rounded.CalendarMonth
    "user", "person" -> Icons.Rounded.Person
    "users", "people", "groups" -> Icons.Rounded.Groups
    "home", "house" -> Icons.Rounded.Home
    "lightbulb", "idea" -> Icons.Rounded.Lightbulb
    "book", "notebook" -> Icons.Rounded.Book
    "bookopen" -> Icons.AutoMirrored.Rounded.MenuBook
    "graduationcap", "school" -> Icons.Rounded.School
    "code", "terminal" -> Icons.Rounded.Code
    "heart" -> Icons.Rounded.Favorite
    "star" -> Icons.Rounded.Star
    "shoppingcart", "cart" -> Icons.Rounded.ShoppingCart
    else -> Icons.Rounded.Folder
}

/** "Today", "Yesterday", "Mon", "18 Dec", "18 Dec 2025" for an ISO timestamp. */
fun friendlyDate(iso: String?, today: LocalDate = LocalDate.now(), zone: ZoneId = ZoneId.systemDefault()): String {
    val date = runCatching { Instant.parse(iso).atZone(zone).toLocalDate() }.getOrNull() ?: return ""
    val days = today.toEpochDay() - date.toEpochDay()
    return when {
        days == 0L -> "Today"
        days == 1L -> "Yesterday"
        days in 2..6 -> date.format(DateTimeFormatter.ofPattern("EEEE", Locale.getDefault()))
        date.year == today.year -> date.format(DateTimeFormatter.ofPattern("d MMM", Locale.getDefault()))
        else -> date.format(DateTimeFormatter.ofPattern("d MMM yyyy", Locale.getDefault()))
    }
}

/** "Good morning" / "Good afternoon" / "Good evening". */
fun greeting(hour: Int): String = when (hour) {
    in 5..11 -> "Good morning"
    in 12..17 -> "Good afternoon"
    else -> "Good evening"
}
