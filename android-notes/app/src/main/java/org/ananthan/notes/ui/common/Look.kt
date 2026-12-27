package org.ananthan.notes.ui.common

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.List
import androidx.compose.material.icons.automirrored.outlined.MenuBook
import androidx.compose.material.icons.automirrored.outlined.Send
import androidx.compose.material.icons.automirrored.outlined.TrendingUp
import androidx.compose.material.icons.outlined.*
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

/** The website's icon (by its name there) as the closest one on the phone; null for a plain folder, which shows letters instead. */
fun iconFor(name: String?): ImageVector? = when (name?.lowercase()?.replace("-", "")) {
    null, "", "folder" -> null
    "activity" -> Icons.Outlined.MonitorHeart
    "alertcircle" -> Icons.Outlined.ErrorOutline
    "archive" -> Icons.Outlined.Archive
    "award" -> Icons.Outlined.EmojiEvents
    "barchart" -> Icons.Outlined.BarChart
    "bell" -> Icons.Outlined.Notifications
    "book", "notebook" -> Icons.Outlined.Book
    "bookopen" -> Icons.AutoMirrored.Outlined.MenuBook
    "bookmark" -> Icons.Outlined.BookmarkBorder
    "box", "package" -> Icons.Outlined.Inventory2
    "briefcase", "work" -> Icons.Outlined.WorkOutline
    "building", "building2", "business" -> Icons.Outlined.Business
    "calculator" -> Icons.Outlined.Calculate
    "calendar", "calendardays" -> Icons.Outlined.CalendarMonth
    "camera" -> Icons.Outlined.PhotoCamera
    "checkcircle" -> Icons.Outlined.CheckCircle
    "clipboard" -> Icons.Outlined.ContentPaste
    "clock" -> Icons.Outlined.Schedule
    "cloud" -> Icons.Outlined.Cloud
    "code" -> Icons.Outlined.Code
    "compass" -> Icons.Outlined.Explore
    "cpu" -> Icons.Outlined.Memory
    "creditcard" -> Icons.Outlined.CreditCard
    "database", "harddrive" -> Icons.Outlined.Storage
    "disc" -> Icons.Outlined.Album
    "dollarsign" -> Icons.Outlined.AttachMoney
    "download" -> Icons.Outlined.Download
    "droplet" -> Icons.Outlined.WaterDrop
    "edit" -> Icons.Outlined.Edit
    "eye" -> Icons.Outlined.Visibility
    "file", "filetext" -> Icons.Outlined.Description
    "film" -> Icons.Outlined.Movie
    "flag" -> Icons.Outlined.Flag
    "folderopen" -> Icons.Outlined.FolderOpen
    "gift" -> Icons.Outlined.CardGiftcard
    "globe" -> Icons.Outlined.Public
    "graduationcap", "school" -> Icons.Outlined.School
    "grid" -> Icons.Outlined.GridView
    "hash" -> Icons.Outlined.Tag
    "headphones" -> Icons.Outlined.Headphones
    "heart" -> Icons.Outlined.FavoriteBorder
    "home", "house" -> Icons.Outlined.Home
    "image" -> Icons.Outlined.Image
    "inbox" -> Icons.Outlined.Inbox
    "info" -> Icons.Outlined.Info
    "key" -> Icons.Outlined.VpnKey
    "layers" -> Icons.Outlined.Layers
    "layout" -> Icons.Outlined.Dashboard
    "lifebuoy" -> Icons.Outlined.Support
    "lightbulb", "idea" -> Icons.Outlined.Lightbulb
    "link" -> Icons.Outlined.Link
    "list" -> Icons.AutoMirrored.Outlined.List
    "lock" -> Icons.Outlined.Lock
    "mail" -> Icons.Outlined.MailOutline
    "map" -> Icons.Outlined.Map
    "mappin" -> Icons.Outlined.Place
    "messagecircle", "messagesquare" -> Icons.Outlined.ChatBubbleOutline
    "mic" -> Icons.Outlined.Mic
    "monitor" -> Icons.Outlined.DesktopWindows
    "moon" -> Icons.Outlined.DarkMode
    "music" -> Icons.Outlined.MusicNote
    "paperclip" -> Icons.Outlined.AttachFile
    "pentool" -> Icons.Outlined.Draw
    "phone" -> Icons.Outlined.Phone
    "piechart" -> Icons.Outlined.PieChart
    "printer" -> Icons.Outlined.Print
    "radio" -> Icons.Outlined.Radio
    "search" -> Icons.Outlined.Search
    "send" -> Icons.AutoMirrored.Outlined.Send
    "server" -> Icons.Outlined.Dns
    "settings" -> Icons.Outlined.Settings
    "share" -> Icons.Outlined.Share
    "shield" -> Icons.Outlined.Shield
    "shoppingbag" -> Icons.Outlined.ShoppingBag
    "shoppingcart", "cart" -> Icons.Outlined.ShoppingCart
    "smartphone", "tablet" -> Icons.Outlined.Smartphone
    "smile" -> Icons.Outlined.SentimentSatisfied
    "star" -> Icons.Outlined.StarBorder
    "store", "shop", "storefront" -> Icons.Outlined.Storefront
    "sun" -> Icons.Outlined.LightMode
    "tag" -> Icons.Outlined.Sell
    "target" -> Icons.Outlined.TrackChanges
    "terminal" -> Icons.Outlined.Terminal
    "thermometer" -> Icons.Outlined.Thermostat
    "thumbsup" -> Icons.Outlined.ThumbUp
    "trash", "trash2" -> Icons.Outlined.Delete
    "trendingup" -> Icons.AutoMirrored.Outlined.TrendingUp
    "truck" -> Icons.Outlined.LocalShipping
    "tv" -> Icons.Outlined.Tv
    "umbrella" -> Icons.Outlined.BeachAccess
    "user", "usercheck", "userminus", "userplus", "person" -> Icons.Outlined.Person
    "users", "people", "groups" -> Icons.Outlined.Groups
    "video" -> Icons.Outlined.Videocam
    "watch" -> Icons.Outlined.Watch
    "wifi" -> Icons.Outlined.Wifi
    "wind" -> Icons.Outlined.Air
    "zap" -> Icons.Outlined.Bolt
    else -> null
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

/** "24 Dec 2026" for a day like "2026-12-24"; what isn't a day stays as it is. */
fun dayText(day: String): String = runCatching { LocalDate.parse(day).format(DateTimeFormatter.ofPattern("d MMM yyyy", Locale.getDefault())) }.getOrDefault(day)

/** "24 Dec", where the year is said elsewhere. */
fun shortDay(day: String): String = runCatching { LocalDate.parse(day).format(DateTimeFormatter.ofPattern("d MMM", Locale.getDefault())) }.getOrDefault(day)

/** "Good morning" / "Good afternoon" / "Good evening". */
fun greeting(hour: Int): String = when (hour) {
    in 5..11 -> "Good morning"
    in 12..17 -> "Good afternoon"
    else -> "Good evening"
}
