package com.foxdebug.acode.runtime

import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.webkit.JavascriptInterface
import androidx.core.os.HandlerCompat
import com.foxdebug.acode.runtime.webview.AppWebView
import java.security.MessageDigest
import java.security.SecureRandom
import kotlin.collections.LinkedHashMap

data class BridgeContext(val webView: AppWebView,val webActivity: BaseWebActivity)

class Bridge(private val webView: AppWebView, private val webActivity: BaseWebActivity) {
    private val definitions: Map<ServiceName, ServiceDefinition> =
        ServiceRegistry.definitions.associateBy { definition -> definition.name }

    private val definitionsByKey: Map<String, ServiceDefinition> =
        ServiceRegistry.definitions.associateBy { definition -> definition.name.key }

    private val services: MutableMap<String, Service> = LinkedHashMap()

    // Asynchronous messages skip the sync barrier a pending frame posts, so
    // bridge calls don't wait for the next draw while the page is busy.
    private val mainHandler: Handler = HandlerCompat.createAsync(Looper.getMainLooper())

    /**
     * Android gives every frame the bridge object, also a web page the agent
     * checks in an iframe. Only the app's own document is told this secret, so
     * only the app can call native code.
     */
    val secret: String = ByteArray(24)
        .also { bytes -> SecureRandom().nextBytes(bytes) }
        .joinToString("") { byte -> "%02x".format(byte) }

    @Volatile
    var generation: Long = 0
        private set

    /** Services created so far, in the order they were requested. */
    val activeServices: List<Service>
        get() = services.values.toList()

    fun initialize() {
        definitions.values
            .filter { definition -> definition.loadOnStart }
            .forEach { definition -> getService(definition) }
    }

    @Synchronized
    fun getService(definition: ServiceDefinition): Service {
        return services.getOrPut(definition.name.key) {
            definition.factory.create().also { service ->
                service.initialize(BridgeContext(webView, webActivity))
                service.serviceInitialize()
            }
        }
    }

    @Synchronized
    fun getService(name: ServiceName): Service? {
        return definitions[name]?.let { definition -> getService(definition) }
    }

    @JavascriptInterface
    fun exec(key: String?, name: String?, action: String, args: String, id: Long): Boolean {
        if (!isApp(key)) {
            Log.w(TAG, "Refused a native call that did not come from the app")
            return false
        }
        val callback = Callback(id, webView)
        val definition = name?.let { definitionsByKey[it] }
        if (definition == null) {
            callback.error("Unknown native service: $name")
            return true
        }
        val requestGeneration = generation
        mainHandler.post {
            if (generation != requestGeneration) return@post
            try {
                val service = getService(definition)
                RuntimeBaseApplication.threadPoolSingle
                    .execute {
                        if (generation != requestGeneration) return@execute
                        try {
                            if (!service.execute(action, args, callback)) {
                                callback.sendPayload(
                                    Payload(Payload.Status.INVALID_ACTION, action)
                                )
                            }
                        } catch (exception: Exception) {
                            Log.e(TAG, "Service $name failed to execute $action", exception)
                            callback.error(exception.toString())
                        }
                    }
            } catch (exception: Exception) {
                Log.e(TAG, "Unable to run service $name", exception)
                callback.error(exception.toString())
            }
        }
        return true
    }

    private fun isApp(key: String?): Boolean {
        return key != null && MessageDigest.isEqual(key.toByteArray(), secret.toByteArray())
    }

    fun postToMain(task: Runnable) {
        mainHandler.post(task)
    }

    fun remapUri(uri: Uri?): Uri? {
        for (service in activeServices) {
            val result = service.remapUri(uri)
            if (result != null) return result
        }
        return null
    }

    fun postMessage(name: String?, value: Any?) {
        for (service in activeServices) service.onMessage(name, value)
    }

    fun reset() {
        generation++
        for (service in activeServices) service.onReset()
    }

    fun destroy() {
        generation++
        for (service in activeServices) service.onDestroy()
        services.clear()
    }

    companion object {
        private const val TAG = "Bridge"
    }
}
