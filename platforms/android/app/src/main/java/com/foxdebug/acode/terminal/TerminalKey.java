package com.foxdebug.acode.terminal;

import android.content.Context;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.SecureRandom;

/**
 * The key of the terminal server (axs). Every app on the phone can reach its
 * port, and web pages can open a WebSocket to it, so it only serves requests
 * that carry this key. The file is in the app's private folder.
 */
final class TerminalKey {

    static final String NAME = "axs-key";

    private TerminalKey() {}

    static synchronized File file(Context context) {
        File file = new File(context.getFilesDir(), NAME);
        if (file.length() > 0) return file;
        File made = new File(context.getFilesDir(), NAME + ".new");
        try (FileOutputStream out = new FileOutputStream(made)) {
            out.write(random().getBytes(StandardCharsets.US_ASCII));
        } catch (IOException error) {
            throw new IllegalStateException("Cannot make the terminal's key", error);
        }
        if (!made.renameTo(file)) {
            throw new IllegalStateException("Cannot save the terminal's key");
        }
        return file;
    }

    static String read(Context context) throws IOException {
        return new String(Files.readAllBytes(file(context).toPath()), StandardCharsets.US_ASCII);
    }

    /** 48 characters nobody can guess. */
    static String random() {
        byte[] bytes = new byte[24];
        new SecureRandom().nextBytes(bytes);
        StringBuilder text = new StringBuilder();
        for (byte value : bytes) text.append(String.format("%02x", value));
        return text.toString();
    }
}
