package com.foxdebug.acode.runtime

import android.os.Handler
import android.os.Looper
import com.foxdebug.acode.runtime.webview.AppWebView

/**
 * The page keeps its unsaved text before its window goes: when the user leaves
 * with Back, and when Android makes a new window, which it does for a new
 * wallpaper and no app can decline. The next page starts after it, so that it
 * finds the text.
 */
internal object PageHandover {
    private const val PATIENCE_MS = 3000L
    private const val ASK_AGAIN_MS = 50L
    private val main = Handler(Looper.getMainLooper())
    private var leaving: AppWebView? = null
    private var next: Runnable? = null

    /** Lets the page finish, then runs [destroy]. */
    fun leave(page: AppWebView, destroy: Runnable) {
        // It never started: there is nothing to keep.
        if (page.url == null) return destroy.run()
        leaving = page
        val end = Runnable {
            if (leaving !== page) return@Runnable
            leaving = null
            destroy.run()
            next?.run()
            next = null
        }
        main.postDelayed(end, PATIENCE_MS)
        page.fireDocumentEvent("pause")
        ask(page, end)
    }

    /** Runs [load] now, or when the page of the old window is gone. */
    fun whenFree(load: Runnable) {
        if (leaving == null) load.run() else next = load
    }

    private fun ask(page: AppWebView, end: Runnable) {
        if (leaving !== page) return
        // Not set at all: the app in it had not started yet.
        page.evaluateJavascript("window.stateKept !== false") { kept ->
            if (kept == "true") end.run() else main.postDelayed({ ask(page, end) }, ASK_AGAIN_MS)
        }
    }
}
