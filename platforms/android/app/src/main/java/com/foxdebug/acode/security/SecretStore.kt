package com.foxdebug.acode.security

import android.util.Log
import com.foxdebug.acode.auth.EncryptedPreferenceManager
import com.foxdebug.acode.runtime.Callback
import com.foxdebug.acode.runtime.Service
import org.json.JSONArray
import org.json.JSONObject

/**
 * Keeps API keys, access tokens and the Kite Cloud session encrypted with a
 * key in the Android Keystore, which never leaves the phone. Without a working
 * Keystore every action fails and nothing is written in plain text here.
 *
 * Actions run on the bridge thread and commit before they answer, so writes
 * keep their order and a confirmed write survives a crash.
 */
class SecretStore : Service() {
    private var opened: EncryptedPreferenceManager? = null

    override fun execute(action: String, args: JSONArray, callback: Callback): Boolean {
        if (action !in ACTIONS) return false
        try {
            run(action, args, callback)
        } catch (error: Exception) {
            // The name of the failure only: never a secret's name or value.
            Log.e(TAG, "$action failed: ${error.javaClass.simpleName}")
            callback.error("The phone's secure storage is not available")
        }
        return true
    }

    private fun run(action: String, args: JSONArray, callback: Callback) {
        val store = store()
        when (action) {
            "read" -> {
                val names = args.getJSONArray(0)
                val found = JSONObject()
                for (index in 0 until names.length()) {
                    val name = names.getString(index)
                    store.getString(name, null)?.let { found.put(name, it) }
                }
                callback.success(found)
            }
            "write" -> confirm(store.setStringSync(args.getString(0), args.getString(1)), callback)
            "remove" -> confirm(store.removeSync(args.getString(0)), callback)
        }
    }

    private fun confirm(saved: Boolean, callback: Callback) {
        if (saved) callback.success() else callback.error("Could not save to secure storage")
    }

    private fun store(): EncryptedPreferenceManager =
        opened ?: EncryptedPreferenceManager(host!!.context, PREFS, false).also { opened = it }

    private companion object {
        const val TAG = "KiteSecretStore"
        const val PREFS = "kite_secrets"
        val ACTIONS = setOf("read", "write", "remove")
    }
}
