package com.foxdebug.acode.server;

import static org.junit.Assert.*;

import org.junit.Test;

public class ByteRangeTest {

    @Test
    public void readsThePartsAPlayerAsksFor() {
        assertRange(0, 99, 100, "bytes=0-");
        assertRange(10, 19, 10, "bytes=10-19");
        assertRange(40, 99, 60, "bytes=40-");
        assertRange(99, 99, 1, "bytes=99-99");
    }

    @Test
    public void neverPromisesMoreThanTheFileHas() {
        assertRange(0, 99, 100, "bytes=0-1048575");
        assertRange(50, 99, 50, "bytes=50-100");
    }

    @Test
    public void readsTheEndOfAFile() {
        assertRange(70, 99, 30, "bytes=-30");
        assertRange(0, 99, 100, "bytes=-5000");
    }

    @Test
    public void leavesTheWholeFileForAnythingElse() {
        for (String header : new String[] {
            null, "", "bytes=", "bytes=-", "bytes=9-3", "bytes=a-b", "items=0-1", "bytes=0-1,5-6",
            "bytes=99999999999999999999-",
        }) {
            assertNull(header, ByteRange.parse(header, 100));
        }
    }

    @Test
    public void startsBehindTheEndWhenItCannotBeSatisfied() {
        assertTrue(ByteRange.parse("bytes=100-", 100).start >= 100);
        assertTrue(ByteRange.parse("bytes=-0", 100).start >= 100);
        assertTrue(ByteRange.parse("bytes=0-", 0).start >= 0);
    }

    private static void assertRange(long start, long end, long length, String header) {
        ByteRange range = ByteRange.parse(header, 100);
        assertEquals(header, start, range.start);
        assertEquals(header, end, range.end);
        assertEquals(header, length, range.length());
    }
}
