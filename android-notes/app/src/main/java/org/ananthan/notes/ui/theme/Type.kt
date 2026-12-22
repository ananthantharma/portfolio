package org.ananthan.notes.ui.theme

import androidx.compose.material3.Typography
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

private val base = Typography()

/** Light, airy headings; calm body text; small labels in spaced capitals (see [smallCaps]). */
val NotesTypography = base.copy(
    displayLarge = base.displayLarge.copy(fontWeight = FontWeight.ExtraLight),
    displayMedium = base.displayMedium.copy(fontWeight = FontWeight.ExtraLight),
    displaySmall = base.displaySmall.copy(fontWeight = FontWeight.Light),
    headlineLarge = base.headlineLarge.copy(fontWeight = FontWeight.Light),
    headlineMedium = base.headlineMedium.copy(fontWeight = FontWeight.Light),
    headlineSmall = base.headlineSmall.copy(fontWeight = FontWeight.Normal),
    titleLarge = base.titleLarge.copy(fontWeight = FontWeight.Normal),
    titleMedium = base.titleMedium.copy(fontWeight = FontWeight.Medium),
    bodyLarge = base.bodyLarge.copy(lineHeight = 24.sp),
    bodyMedium = base.bodyMedium.copy(lineHeight = 20.sp),
    labelSmall = base.labelSmall.copy(fontWeight = FontWeight.SemiBold, letterSpacing = 1.2.sp),
)

/** Spaced-capitals label style ("CURRENT STREAK"), as in the reference design. */
val smallCaps get() = NotesTypography.labelSmall
