package com.foxdebug.acode.security

import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class FirstCallerTest {
    @Test
    fun onlyTheFirstCallerGetsTheKey() {
        val caller = FirstCaller()
        assertFalse(caller.isValid(""))
        assertFalse(caller.isValid(null))
        val key = caller.claim()
        assertTrue(caller.isValid(key))
        assertNull(caller.claim())
        assertFalse(caller.isValid("$key "))
        assertFalse(caller.isValid(""))
    }

    @Test
    fun aNewPageGetsANewKeyAndTheOldOneEnds() {
        val caller = FirstCaller()
        val old = caller.claim()
        caller.reset()
        assertFalse(caller.isValid(old))
        val next = caller.claim()
        assertNotEquals(old, next)
        assertTrue(caller.isValid(next))
        assertFalse(caller.isValid(old))
    }
}
