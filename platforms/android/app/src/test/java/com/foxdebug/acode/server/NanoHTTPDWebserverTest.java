package com.foxdebug.acode.server;

import static org.junit.Assert.*;

import com.foxdebug.acode.MainActivity;
import com.foxdebug.acode.runtime.BaseWebActivity;
import com.foxdebug.acode.runtime.Callback;
import com.foxdebug.acode.runtime.Payload;
import com.foxdebug.acode.runtime.webview.AppWebView;
import com.foxdebug.acode.runtime.ClosedPages;
import fi.iki.elonen.NanoHTTPD.IHTTPSession;
import fi.iki.elonen.NanoHTTPD.Method;
import fi.iki.elonen.NanoHTTPD.Response;
import java.io.File;
import java.io.InputStream;
import java.lang.reflect.Proxy;
import java.net.HttpURLConnection;
import java.net.Socket;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 29)
public class NanoHTTPDWebserverTest {

    @Rule
    public final ClosedPages closedPages = new ClosedPages();

    private NanoHTTPDWebserver server;
    private ActivityController<BaseWebActivity> controller;
    private AppWebView view;

    @Before
    @SuppressWarnings("unchecked")
    public void start() throws Exception {
        Class<BaseWebActivity> activity = (Class<BaseWebActivity>) (Class<?>) MainActivity.class;
        controller = Robolectric.buildActivity(activity).setup();
        view = (AppWebView) controller.get().getContentView().getChildAt(0);
        server = new NanoHTTPDWebserver(0, RuntimeEnvironment.getApplication());
        server.start();
    }

    @After
    public void stop() {
        server.stop();
        controller.close();
    }

    @Test
    public void keepsUtf8InTheRequestAndTheAnswer() throws Exception {
        String text = "{\"name\":\"اردو फ़ाइल.js\"}";
        answerWith(request -> new JSONObject()
            .put("status", 202)
            .put("body", request.getString("body"))
            .put("headers", new JSONObject().put("Content-Type", "application/json; charset=utf-8")));
        HttpURLConnection connection = post(text);
        assertEquals(202, connection.getResponseCode());
        assertEquals(text, read(connection.getInputStream()));
    }

    @Test
    public void passesEachHeaderOnByItsName() throws Exception {
        answerWith(request -> {
            JSONObject headers = new JSONObject(request.toString()).getJSONObject("headers");
            return new JSONObject()
                .put("status", 200)
                .put("body", headers.getString("authorization") + " " + headers.getString("host"));
        });
        HttpURLConnection connection = open();
        connection.setRequestProperty("Authorization", "Bearer key");
        connection.getOutputStream().write('1');
        assertEquals(
            "Bearer key 127.0.0.1:" + server.getListeningPort(),
            read(connection.getInputStream()));
    }

    @Test
    public void sendsThePartOfAFileThatThePlayerAsksFor() throws Exception {
        File file = File.createTempFile("clip", ".txt");
        Files.write(file.toPath(), "0123456789".getBytes(StandardCharsets.UTF_8));
        answerWith(request -> new JSONObject().put("path", file.toURI().toString().replace("file:/", "file:///")));
        String[][] asked = {
            { "bytes=2-4", "206", "234", "bytes 2-4/10" },
            { "bytes=6-1048575", "206", "6789", "bytes 6-9/10" },
            { "bytes=-3", "206", "789", "bytes 7-9/10" },
            { "bytes=4-2", "200", "0123456789", null },
        };
        for (String[] it : asked) {
            HttpURLConnection connection = open();
            connection.setRequestProperty("Range", it[0]);
            connection.getOutputStream().write('1');
            assertEquals(it[0], Integer.parseInt(it[1]), connection.getResponseCode());
            assertEquals(it[0], it[2], read(connection.getInputStream()));
            assertEquals(it[0], it[3], connection.getHeaderField("Content-Range"));
        }
    }

    // Node refuses an answer that names its length twice. A packed one has no length at all.
    @Test
    public void saysTheLengthOfAFileOnce() throws Exception {
        File file = File.createTempFile("page", ".html");
        Files.write(file.toPath(), "0123456789".getBytes(StandardCharsets.UTF_8));
        answerWith(request -> new JSONObject().put("path", file.toURI().toString().replace("file:/", "file:///")));
        String[][] asked = {
            { "", "content-length: 10" },
            { "Range: bytes=2-4\r\n", "content-length: 3" },
            { "Accept-Encoding: gzip\r\n", "" },
        };
        for (String[] it : asked) {
            try (Socket socket = new Socket("127.0.0.1", server.getListeningPort())) {
                socket.setSoTimeout(5000);
                socket.getOutputStream().write(("GET /page.html HTTP/1.1\r\nHost: 127.0.0.1\r\n"
                    + it[0] + "Connection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                String answer = new String(socket.getInputStream().readAllBytes(), StandardCharsets.ISO_8859_1);
                String lengths = answer.substring(0, answer.indexOf("\r\n\r\n")).toLowerCase(Locale.ROOT).lines()
                    .filter(line -> line.startsWith("content-length"))
                    .collect(Collectors.joining(", "));
                assertEquals(it[0], it[1], lengths);
            }
        }
    }

    @Test
    public void saysSoWhenTheAppIsNotReady() throws Exception {
        assertEquals(503, post("{}").getResponseCode());
    }

    @Test
    public void refusesAHugeBodyWithoutReadingIt() throws Exception {
        answerWith(request -> new JSONObject().put("status", 200));
        try (Socket socket = new Socket("127.0.0.1", server.getListeningPort())) {
            socket.setSoTimeout(5000);
            socket.getOutputStream().write(("POST /mcp HTTP/1.1\r\nHost: 127.0.0.1\r\n"
                + "Content-Type: application/json\r\nContent-Length: 9437184\r\n\r\n{")
                .getBytes(StandardCharsets.US_ASCII));
            assertTrue(read(socket.getInputStream()).startsWith("HTTP/1.1 413"));
        }
    }

    @Test
    public void letsAWaitingRequestGoWhenItStops() throws Exception {
        CompletableFuture<String> arrived = new CompletableFuture<>();
        server.onRequestCallbackContext = callback(request -> arrived.complete("yes"));
        CompletableFuture<Object> result = CompletableFuture.supplyAsync(() -> {
            try {
                return post("{}").getResponseCode();
            } catch (Exception closed) {
                return closed;
            }
        });
        arrived.get(5, TimeUnit.SECONDS);
        server.stop();
        assertNotNull(result.get(5, TimeUnit.SECONDS));
    }

    // A client asks again when its connection ends, and that can slip in while the port closes.
    @Test
    public void refusesARequestThatComesAfterItStopped() throws Exception {
        server.onRequestCallbackContext = callback(request -> null);
        server.stop();
        IHTTPSession late = (IHTTPSession) Proxy.newProxyInstance(
            getClass().getClassLoader(),
            new Class<?>[] { IHTTPSession.class },
            (session, method, arguments) -> switch (method.getName()) {
                case "getHeaders" -> Map.of();
                case "getMethod" -> Method.POST;
                case "getUri" -> "/mcp";
                default -> null;
            });
        Response response = CompletableFuture.supplyAsync(() -> server.serve(late)).get(5, TimeUnit.SECONDS);
        assertEquals(503, response.getStatus().getRequestStatus());
    }

    private interface Handler<T> {
        T handle(JSONObject request) throws Exception;
    }

    private void answerWith(Handler<JSONObject> handler) {
        server.onRequestCallbackContext = callback(request -> {
            server.answer(request.getString("requestId"), handler.handle(request));
            return null;
        });
    }

    private Callback callback(Handler<?> handler) {
        return new Callback(1, view) {
            @Override
            public synchronized void sendPayload(Payload payload) {
                try {
                    handler.handle(payload.toJSON(1, 0).getJSONObject("data"));
                } catch (Exception error) {
                    throw new AssertionError(error);
                }
            }
        };
    }

    private HttpURLConnection open() throws Exception {
        URL url = new URL("http://127.0.0.1:" + server.getListeningPort() + "/mcp");
        HttpURLConnection connection = (HttpURLConnection) url.openConnection();
        connection.setRequestMethod("POST");
        connection.setRequestProperty("Content-Type", "application/json");
        connection.setDoOutput(true);
        connection.setReadTimeout(5000);
        return connection;
    }

    private HttpURLConnection post(String text) throws Exception {
        HttpURLConnection connection = open();
        connection.getOutputStream().write(text.getBytes(StandardCharsets.UTF_8));
        return connection;
    }

    private static String read(InputStream stream) throws Exception {
        byte[] bytes = new byte[4096];
        int size = stream.read(bytes);
        return new String(bytes, 0, size, StandardCharsets.UTF_8);
    }
}
