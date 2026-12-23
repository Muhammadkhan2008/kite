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
import java.util.concurrent.atomic.AtomicLong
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
    private val secret: String = ByteArray(24)
        .also { bytes -> SecureRandom().nextBytes(bytes) }
        .joinToString("") { byte -> "%02x".format(byte) }

    private val pages = AtomicLong()

    /** The page that native code works for. A reload makes the next one. */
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
        val page = pageOf(key)
        if (page == null) {
            Log.w(TAG, "Refused a native call that did not come from the app")
            return false
        }
        val callback = Callback(id, webView, page)
        val definition = name?.let { definitionsByKey[it] }
        if (definition == null) {
            callback.error("Unknown native service: $name")
            return true
        }
        mainHandler.post {
            // Its first call shows that a page is there. Android may tell of its
            // start later, when what the page asked for would be lost.
            if (page > generation) reset(page)
            if (page < generation) return@post
            try {
                val service = getService(definition)
                RuntimeBaseApplication.threadPoolSingle
                    .execute {
                        if (page < generation) return@execute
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

    /** What a new page of the app needs to call native code. */
    fun keyForNextPage(): String = "${pages.incrementAndGet()}-$secret"

    /** The number of the page that has this key, or null when it is not the app's. */
    private fun pageOf(key: String?): Long? {
        if (key == null) return null
        val given = key.substringAfter('-').toByteArray()
        if (!MessageDigest.isEqual(given, secret.toByteArray())) return null
        return key.substringBefore('-').toLongOrNull()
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

    /** The page before this one is gone, and with it what it waited for. */
    fun reset(page: Long) {
        generation = page
        for (service in activeServices) service.onReset()
    }

    fun destroy() {
        generation = Long.MAX_VALUE
        for (service in activeServices) service.onDestroy()
        services.clear()
    }

    companion object {
        private const val TAG = "Bridge"
    }
}
