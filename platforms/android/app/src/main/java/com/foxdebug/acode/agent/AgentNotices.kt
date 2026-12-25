package com.foxdebug.acode.agent

import android.annotation.SuppressLint
import android.app.Notification
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.foxdebug.acode.MainActivity
import com.foxdebug.acode.R

/** What the agent says outside of Kite. */
@SuppressLint("MissingPermission")
class AgentNotices(private val context: Context) {
    private val manager = NotificationManagerCompat.from(context)

    init {
        manager.createNotificationChannelsCompat(
            listOf(
                NotificationChannelCompat.Builder(
                    WORK_CHANNEL, NotificationManagerCompat.IMPORTANCE_LOW
                ).setName("Agent at work").setShowBadge(false).build(),
                NotificationChannelCompat.Builder(
                    NEWS_CHANNEL, NotificationManagerCompat.IMPORTANCE_HIGH
                ).setName("Agent questions and results").build(),
            )
        )
    }

    /** Stays while the agent works. */
    fun work(text: String): Notification =
        notice(WORK_CHANNEL, "Agent is working", text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            // Android would fold it up with the terminal's, and Stop with it.
            .setGroup(WORK_CHANNEL)
            .addAction(button("Stop", STOP))
            .build()

    fun showWork(text: String) = manager.notify(WORK, work(text))

    /** @param question told back with the answer, so an old notice answers nothing */
    fun ask(question: String, title: String, text: String, choices: List<String>) {
        val notice = notice(NEWS_CHANNEL, title, text)
        if (DENY in choices) notice.addAction(button("Deny", DENY, question))
        if (ALLOW in choices) notice.addAction(button("Allow", ALLOW, question))
        manager.notify(NEWS, notice.build())
    }

    fun tell(title: String, text: String) =
        manager.notify(NEWS, notice(NEWS_CHANNEL, title, text).build())

    fun interrupted() =
        tell("The agent was interrupted", "Kite was closed. Open the chat and tap Continue to go on.")

    fun withdraw() = manager.cancel(NEWS)

    private fun notice(channel: String, title: String, text: String) =
        NotificationCompat.Builder(context, channel)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setPriority(
                if (channel == NEWS_CHANNEL) NotificationCompat.PRIORITY_HIGH
                else NotificationCompat.PRIORITY_LOW
            )
            .setContentIntent(open())
            .setAutoCancel(true)
            // The text can hold a command, which is not for the lock screen.
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(
                NotificationCompat.Builder(context, channel)
                    .setSmallIcon(R.drawable.ic_notification)
                    .setContentTitle(title)
                    .build()
            )

    private fun button(label: String, choice: String, question: String = "") =
        NotificationCompat.Action.Builder(0, label, tap(choice, question))
            .setAuthenticationRequired(choice == ALLOW)
            .build()

    private fun tap(choice: String, question: String): PendingIntent =
        PendingIntent.getBroadcast(
            context,
            0,
            Intent(context, AgentTaps::class.java).setAction(choice).putExtra(QUESTION, question),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

    private fun open(): PendingIntent =
        PendingIntent.getActivity(
            context,
            0,
            Intent(context, MainActivity::class.java).setAction(OPEN),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

    companion object {
        const val WORK = 20
        const val NEWS = 21
        const val WORK_CHANNEL = "agent_work"
        const val NEWS_CHANNEL = "agent_news"
        const val QUESTION = "question"
        const val ALLOW = "allow"
        const val DENY = "deny"
        const val STOP = "stop"
        const val OPEN = "com.foxdebug.acode.action.OPEN_AGENT"
    }
}
