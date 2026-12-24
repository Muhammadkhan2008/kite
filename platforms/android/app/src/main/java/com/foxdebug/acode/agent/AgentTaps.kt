package com.foxdebug.acode.agent

import android.app.KeyguardManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.widget.Toast

/** The buttons of the agent's notifications. */
class AgentTaps : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val choice = intent.action ?: return
        // Android 12 asks for the lock itself. Whoever holds the phone allows nothing.
        if (choice == AgentNotices.ALLOW &&
            context.getSystemService(KeyguardManager::class.java).isDeviceLocked
        ) {
            Toast.makeText(context, "Unlock the phone first", Toast.LENGTH_SHORT).show()
            return
        }
        if (choice != AgentNotices.STOP) AgentNotices(context).withdraw()
        AgentWork.current?.answer(choice, intent.getStringExtra(AgentNotices.QUESTION).orEmpty())
    }
}
