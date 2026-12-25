package com.foxdebug.acode.runtime

import android.graphics.Color
import android.view.Window
import androidx.core.view.WindowCompat

/** The icons on Android's bars: dark ones on a light color, light ones on a dark color. */
object SystemBars {
    @JvmStatic
    fun setStatusIcons(window: Window, background: Int) {
        controller(window).isAppearanceLightStatusBars = isLight(background)
    }

    @JvmStatic
    fun setNavigationIcons(window: Window, background: Int) {
        controller(window).isAppearanceLightNavigationBars = isLight(background)
    }

    private fun controller(window: Window) =
        WindowCompat.getInsetsController(window, window.decorView)

    private fun isLight(color: Int): Boolean {
        val luminance =
            0.299 * Color.red(color) + 0.587 * Color.green(color) + 0.114 * Color.blue(color)
        return luminance > 127.5
    }
}
