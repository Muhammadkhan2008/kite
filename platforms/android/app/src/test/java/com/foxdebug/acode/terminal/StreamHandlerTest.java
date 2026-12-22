package com.foxdebug.acode.terminal;

import static org.junit.Assert.*;

import java.util.Collections;
import java.util.List;
import java.util.ArrayList;
import org.junit.Test;

/** Runs real programs: what they print must arrive before their exit. */
public class StreamHandlerTest {

    private final List<String> lines = Collections.synchronizedList(new ArrayList<>());

    private int run(String script, int millisPerLine) throws Exception {
        Process process = new ProcessBuilder("sh", "-c", script).start();
        return StreamHandler.follow(process, (type, line) -> {
            if (millisPerLine > 0) {
                try {
                    Thread.sleep(millisPerLine);
                } catch (InterruptedException ignored) {
                    return;
                }
            }
            lines.add(type + ":" + line);
        });
    }

    @Test
    public void deliversTheLastLineBeforeTheExitCode() throws Exception {
        // The program is long gone while its lines are still being passed on.
        assertEquals(3, run("seq 1 200; echo last; exit 3", 5));
        assertEquals(201, lines.size());
        assertEquals("stdout:last", lines.get(200));
    }

    @Test
    public void readsBothStreamsAtOnce() throws Exception {
        // More than a pipe holds, on the stream that used to be read second.
        assertEquals(0, run("seq 1 60000 >&2; echo done", 0));
        assertEquals(60001, lines.size());
        assertTrue(lines.contains("stdout:done"));
        assertTrue(lines.contains("stderr:60000"));
    }

    @Test(timeout = 5000)
    public void doesNotWaitForWhatWasLeftRunning() throws Exception {
        assertEquals(0, run("sleep 20 & echo started", 0));
        assertEquals("stdout:started", lines.get(0));
    }
}
