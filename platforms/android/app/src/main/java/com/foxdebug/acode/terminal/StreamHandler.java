package com.foxdebug.acode.terminal;

import java.io.*;

public class StreamHandler {

    /** Silence after a program's exit that counts as the end of its output. */
    private static final long QUIET_MS = 500;

    public interface OutputListener {
        /** @param type "stdout" or "stderr" */
        void onLine(String type, String line);
    }

    /**
     * Passes on what a process writes, line by line and without the line
     * break, and returns its exit code after the last line.
     */
    public static int follow(Process process, OutputListener listener) throws InterruptedException {
        LineReader stdout = new LineReader(process.getInputStream(), "stdout", listener);
        LineReader stderr = new LineReader(process.getErrorStream(), "stderr", listener);
        stdout.start();
        stderr.start();
        int exitCode = process.waitFor();
        stdout.finish();
        stderr.finish();
        return exitCode;
    }

    /**
     * Writes input to an OutputStream
     */
    public static void writeToStream(OutputStream outputStream, String input) throws IOException {
        outputStream.write((input + "\n").getBytes());
        outputStream.flush();
    }

    private static class LineReader extends Thread {
        private final InputStream stream;
        private final String type;
        private final OutputListener listener;
        private volatile long lastLine;

        LineReader(InputStream stream, String type, OutputListener listener) {
            this.stream = stream;
            this.type = type;
            this.listener = listener;
        }

        @Override
        public void run() {
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(stream))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    lastLine = System.nanoTime();
                    listener.onLine(type, line);
                }
            } catch (IOException ignored) {
                // The process was killed.
            }
        }

        /**
         * Waits for what the program wrote last. Something it left running in
         * the background can keep the stream open, so silence ends the wait too.
         */
        void finish() throws InterruptedException {
            lastLine = System.nanoTime();
            while (isAlive() && System.nanoTime() - lastLine < QUIET_MS * 1_000_000) {
                join(QUIET_MS / 10);
            }
        }
    }
}
