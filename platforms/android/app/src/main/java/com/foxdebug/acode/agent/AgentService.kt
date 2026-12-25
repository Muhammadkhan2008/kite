package com.foxdebug.acode.agent

import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

/**
 * Tells Android that Kite is busy while the agent works, so it neither ends
 * Kite nor puts the phone to sleep. Used on the main thread only.
 */
class AgentService : Service() {
    private lateinit var notices: AgentNotices
    private lateinit var awake: PowerManager.WakeLock
    private var lastStart = 0

    override fun onCreate() {
        super.onCreate()
        running = this
        notices = AgentNotices(this)
        awake = getSystemService(PowerManager::class.java)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Kite:Agent")
        awake.setReferenceCounted(false)
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        lastStart = startId
        startForeground(AgentNotices.WORK, notices.work(text))
        if (isWanted) stayAwake(true) else finish()
        return START_NOT_STICKY
    }

    /** Swiped away: the page, and the agent with it, is gone. */
    override fun onTaskRemoved(rootIntent: Intent?) {
        notices.interrupted()
        stop()
    }

    override fun onDestroy() {
        stayAwake(false)
        running = null
        super.onDestroy()
    }

    private fun say(isWaiting: Boolean) {
        notices.showWork(text)
        // The user can take an hour to answer. That needs no awake phone.
        stayAwake(!isWaiting)
    }

    private fun stayAwake(on: Boolean) {
        if (on) awake.acquire(LONGEST_STEP)
        else if (awake.isHeld) awake.release()
    }

    private fun finish() {
        stayAwake(false)
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        // Not a start that Android has yet to deliver: it must get its notice.
        stopSelf(lastStart)
    }

    companion object {
        private const val LONGEST_STEP = 30 * 60 * 1000L
        private var running: AgentService? = null
        private var text = ""

        var isWanted = false
            private set

        fun start(context: Context, text: String) {
            isWanted = true
            this.text = text
            ContextCompat.startForegroundService(context, Intent(context, AgentService::class.java))
        }

        fun say(text: String, isWaiting: Boolean) {
            this.text = text
            // A page that is being closed still talks: its notice would stay for good.
            if (isWanted) running?.say(isWaiting)
        }

        /** A service that is still starting ends itself in onStartCommand. */
        fun stop() {
            isWanted = false
            running?.finish()
        }
    }
}
