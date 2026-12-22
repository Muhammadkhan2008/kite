package com.foxdebug.acode.terminal;

import static org.junit.Assert.*;

import android.content.Context;
import java.io.File;
import java.net.URI;
import java.nio.file.Files;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import org.java_websocket.client.WebSocketClient;
import org.java_websocket.handshake.ServerHandshake;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 29)
public class TerminalKeyTest {

    @Test
    public void keepsOneLongKeyInThePrivateFolder() throws Exception {
        Context context = RuntimeEnvironment.getApplication();
        File file = TerminalKey.file(context);
        String key = new String(Files.readAllBytes(file.toPath()));
        assertTrue(key.matches("[0-9a-f]{48}"));
        assertEquals(context.getFilesDir(), file.getParentFile());
        assertEquals(key, new String(Files.readAllBytes(TerminalKey.file(context).toPath())));
        assertNotEquals(TerminalKey.random(), TerminalKey.random());
    }

    @Test
    public void everyProcessKiteStartsKnowsWhereTheKeyIs() {
        Context context = RuntimeEnvironment.getApplication();
        context.getApplicationInfo().nativeLibraryDir = "/data/app/lib";
        ProcessBuilder builder = new ProcessManager(context).createProcessBuilder("true", false);
        assertEquals(TerminalKey.file(context).getAbsolutePath(), builder.environment().get("AXS_KEY_FILE"));
    }

    @Test
    public void aStreamOnlyOpensAtItsSecretAddress() throws Exception {
        ProcessServer server = new ProcessServer(0, new String[] {"echo", "hi"});
        server.startAndAwait();
        try {
            String address = server.address();
            assertEquals(1008, closeCode("ws://127.0.0.1:" + address.split("/")[0] + "/"));
            assertEquals(1000, closeCode("ws://127.0.0.1:" + address));
        } finally {
            server.stop(1000);
        }
    }

    private static int closeCode(String url) throws Exception {
        CompletableFuture<Integer> closed = new CompletableFuture<>();
        WebSocketClient client = new WebSocketClient(new URI(url)) {
            @Override public void onOpen(ServerHandshake handshake) {}
            @Override public void onMessage(String text) {}
            @Override public void onMessage(java.nio.ByteBuffer bytes) {}
            @Override public void onClose(int code, String reason, boolean remote) { closed.complete(code); }
            @Override public void onError(Exception error) { closed.completeExceptionally(error); }
        };
        client.connect();
        return closed.get(10, TimeUnit.SECONDS);
    }
}
