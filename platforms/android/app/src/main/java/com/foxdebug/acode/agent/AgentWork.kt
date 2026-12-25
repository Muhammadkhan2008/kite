package com.foxdebug.acode.agent

import android.content.Intent
import com.foxdebug.acode.runtime.BridgeContext
import com.foxdebug.acode.runtime.Callback
import com.foxdebug.acode.runtime.Payload
import com.foxdebug.acode.runtime.Service
import org.json.JSONArray
import org.json.JSONObject

/** The page's side of the agent's service and notifications. */
class AgentWork : Service() {
    private val activity get() = host!!.activity
    private val notices by lazy { AgentNotices(activity.applicationContext) }
    private var listener: Callback? = null

    override fun initialize(bridgeContext: BridgeContext) {
        super.initialize(bridgeContext)
        current = this
    }

    override fun execute(action: String, args: JSONArray, callback: Callback): Boolean {
        val task: () -> Unit = when (action) {
            "listen" -> {
                listener = callback
                return true
            }
            "start" -> { -> AgentService.start(activity.applicationContext, args.getString(0)) }
            "say" -> { -> AgentService.say(args.getString(0), args.getBoolean(1)) }
            "stop" -> { -> AgentService.stop() }
            "ask" -> { ->
                val choices = args.getJSONArray(3)
                notices.ask(
                    args.getString(0), args.getString(1), args.getString(2),
                    List(choices.length(), choices::getString)
                )
            }
            "tell" -> { -> notices.tell(args.getString(0), args.getString(1)) }
            "withdraw" -> { -> notices.withdraw() }
            else -> return false
        }
        activity.runOnUiThread {
            try {
                task()
                callback.success()
            } catch (exception: Exception) {
                // Android may refuse to start a service once Kite is in the background.
                callback.error(exception.message)
            }
        }
        return true
    }

    /** @param choice what was tapped: a button, or "open" for the notice itself */
    fun answer(choice: String, question: String) {
        val answer = JSONObject().put("choice", choice).put("question", question)
        listener?.sendPayload(Payload(Payload.Status.OK, answer).apply { keepCallback = true })
    }

    override fun onNewIntent(intent: Intent?) {
        if (intent?.action == AgentNotices.OPEN) answer("open", "")
    }

    /** A new page knows nothing of the old one's task. */
    override fun onReset() = end()

    override fun onDestroy() {
        end()
        if (current === this) current = null
    }

    private fun end() {
        listener = null
        activity.runOnUiThread {
            if (!AgentService.isWanted) return@runOnUiThread
            notices.interrupted()
            AgentService.stop()
        }
    }

    companion object {
        var current: AgentWork? = null
            private set
    }
}
