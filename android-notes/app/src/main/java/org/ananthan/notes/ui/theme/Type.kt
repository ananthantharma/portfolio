@file:OptIn(ExperimentalTextApi::class)

package org.ananthan.notes.ui.theme

import androidx.compose.material3.Typography
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import org.ananthan.notes.R

private fun cut(weight: FontWeight) = Font(R.font.geist, weight, variationSettings = FontVariation.Settings(FontVariation.weight(weight.weight)))

/** Geist, as on the website's notes page. One file holds every weight; letters it lacks come from the phone. */
val Geist = FontFamily(cut(FontWeight.Normal), cut(FontWeight.Medium), cut(FontWeight.SemiBold), cut(FontWeight.Bold))

private fun style(size: Double, line: Int, weight: FontWeight, tight: Double = 0.0) =
    TextStyle(fontFamily = Geist, fontSize = size.sp, lineHeight = line.sp, fontWeight = weight, letterSpacing = tight.em)

/** Small, firm headings and compact text: more fits on a screen. */
val NotesTypography = Typography(
    displayLarge = style(34.0, 40, FontWeight.SemiBold, -0.025),
    displayMedium = style(30.0, 36, FontWeight.SemiBold, -0.025),
    displaySmall = style(27.0, 33, FontWeight.SemiBold, -0.02),
    headlineLarge = style(24.0, 30, FontWeight.SemiBold, -0.02),
    headlineMedium = style(21.0, 27, FontWeight.SemiBold, -0.015),
    headlineSmall = style(18.0, 24, FontWeight.SemiBold, -0.01),
    titleLarge = style(17.0, 23, FontWeight.SemiBold, -0.01),
    titleMedium = style(15.0, 20, FontWeight.Medium),
    titleSmall = style(13.5, 18, FontWeight.SemiBold),
    bodyLarge = style(15.5, 22, FontWeight.Normal),
    bodyMedium = style(14.5, 20, FontWeight.Normal),
    bodySmall = style(13.0, 18, FontWeight.Normal),
    labelLarge = style(14.0, 18, FontWeight.Medium),
    labelMedium = style(12.5, 16, FontWeight.Medium),
    labelSmall = style(11.5, 15, FontWeight.Medium),
)

/** Figures of equal width, so amounts line up under each other. */
val TextStyle.figures: TextStyle get() = copy(fontFeatureSettings = "tnum")
