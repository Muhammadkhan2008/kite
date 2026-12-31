package com.foxdebug.acode.security

import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64

/**
 * A key for whoever asks first. Extensions run in the same page as Kite, so a
 * native service cannot tell who calls. Kite asks before any of them loads, and
 * each new page of the app starts again.
 */
class FirstCaller {
    @Volatile
    private var key: String? = null

    /** The key, or null when it was given out already. */
    @Synchronized
    fun claim(): String? {
        if (key != null) return null
        val bytes = ByteArray(32).also { SecureRandom().nextBytes(it) }
        return Base64.getEncoder().encodeToString(bytes).also { key = it }
    }

    fun isValid(given: String?): Boolean {
        val expected = key ?: return false
        return given != null && MessageDigest.isEqual(given.toByteArray(), expected.toByteArray())
    }

    fun reset() {
        key = null
    }
}
