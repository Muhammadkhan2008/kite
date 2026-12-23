package com.foxdebug.acode.runtime.webview

import android.webkit.WebView
import com.foxdebug.acode.runtime.RuntimeBaseApplication

/**
 * WebView opens some fonts of Google Play services when it starts. Up to
 * Android 14 it then holds on to that service until its unused Java objects are
 * collected, which can take hours in a quiet app. Android ends every app that
 * holds a service whose app restarts, as Play services does for each update.
 */
internal object BorrowedFonts {
    /** The last font can take 10 seconds when Play services has to start first. */
    private val DELAYS_MS = longArrayOf(3000, 10_000, 30_000)

    fun giveBack(view: WebView) {
        for (delay in DELAYS_MS) view.postDelayed({
            RuntimeBaseApplication.threadPool.execute { Runtime.getRuntime().gc() }
        }, delay)
    }
}
