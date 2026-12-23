package com.foxdebug.acode.ftp;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

import android.app.AlertDialog;
import android.os.Looper;
import com.foxdebug.acode.MainActivity;
import com.foxdebug.acode.runtime.BaseWebActivity;
import com.foxdebug.acode.runtime.BridgeContext;
import com.foxdebug.acode.runtime.Callback;
import com.foxdebug.acode.runtime.Payload;
import com.foxdebug.acode.runtime.webview.AppWebView;
import com.foxdebug.acode.runtime.ClosedPages;
import java.io.File;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowAlertDialog;

/** The service as the page uses it, against a small server. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 29)
public class FtpTest {

    @Rule
    public final ClosedPages closedPages = new ClosedPages();

    @Rule
    public TemporaryFolder folder = new TemporaryFolder();

    private final Ftp ftp = new Ftp();
    private FakeFtpServer server;
    private ActivityController<BaseWebActivity> controller;
    private AppWebView view;
    private File home;

    @Before
    @SuppressWarnings("unchecked")
    public void start() throws Exception {
        Class<BaseWebActivity> activity = (Class<BaseWebActivity>) (Class<?>) MainActivity.class;
        controller = Robolectric.buildActivity(activity).setup();
        view = (AppWebView) controller.get().getContentView().getChildAt(0);
        ftp.initialize(new BridgeContext(view, controller.get()));
        home = folder.newFolder("server", "home");
        server = new FakeFtpServer(home.getParentFile());
    }

    @After
    public void stop() throws Exception {
        server.close();
        controller.close();
    }

    @Test
    public void ftpsNeverSendsThePasswordInTheClear() throws Exception {
        CompletableFuture<Object> connecting = connect("ftps", "right");
        assertTrue(message().contains(FtpTrust.fingerprint(server.certificate)));
        assertFalse(heard().contains("PASS"));
        press(AlertDialog.BUTTON_POSITIVE);
        String id = (String) wait(connecting);
        write("notes.txt", "hello");
        assertEquals("hello", download(id, "/home/notes.txt"));
        for (String line : server.heard) {
            boolean isBefore = line.startsWith("AUTH");
            assertTrue(line, isBefore || line.startsWith("TLS "));
        }
        assertTrue(heard(), heard().contains("TLS PASS right"));
        assertTrue(heard(), heard().contains("TLS PROT P"));
        // The user is asked once.
        ftp.execute("disconnect", args(id), new Answer(new CompletableFuture<>()));
        assertEquals(id, wait(connect("ftps", "right")));
    }

    @Test
    public void ftpsStopsWhenTheUserDoesNotTrustTheServer() throws Exception {
        CompletableFuture<Object> connecting = connect("ftps", "right");
        message();
        press(AlertDialog.BUTTON_NEGATIVE);
        assertRefused(connecting, "is not trusted. The password was not sent.");
        assertFalse(heard(), heard().contains("PASS"));
    }

    @Test
    public void ftpsAsksAgainWhenTheCertificateIsAnotherOne() throws Exception {
        CompletableFuture<Object> first = connect("ftps", "right");
        message();
        press(AlertDialog.BUTTON_POSITIVE);
        wait(first);
        String before = FtpTrust.fingerprint(server.certificate);
        server.newCertificate();
        server.hangUp();
        ShadowAlertDialog.reset();
        CompletableFuture<Object> second = connect("ftps", "other");
        String text = message();
        assertTrue(text, text.contains("Before: " + before));
        assertTrue(text, text.contains(FtpTrust.fingerprint(server.certificate)));
        press(AlertDialog.BUTTON_NEGATIVE);
        assertRefused(second, "is not trusted");
        assertFalse(heard(), heard().contains("PASS other"));
    }

    @Test
    public void ftpsDoesNotFallBackToFtp() throws Exception {
        server.hasTls = false;
        assertRefused(connect("ftps", "right"), "This server does not offer FTPS. The password was not sent.");
        assertFalse(heard(), heard().contains("PASS"));
    }

    @Test
    public void aWrongPasswordIsNotTriedAgain() throws Exception {
        wait(connect("ftp", "right"));
        assertRefused(connect("ftp", "wrong"), "530 Login incorrect.");
        assertEquals(1, server.heard.stream().filter("PASS wrong"::equals).count());
    }

    @Test
    public void saysWhatTheServerRefuses() throws Exception {
        String id = (String) wait(connect("ftp", "right"));
        write("keep.txt", "mine");
        File full = new File(home, "full");
        assertTrue(full.mkdir());
        write("full/a.txt", "a");
        server.refusesDeletes = true;
        String no = "The server refused: 550 Permission denied.";
        assertRefused(call("deleteFile", id, "/home/keep.txt"), no);
        assertRefused(call("deleteDirectory", id, "/home/full"), no);
        assertRefused(call("createDirectory", id, "/home/full"), no);
        assertRefused(call("rename", id, "/home/none.txt", "/home/new.txt"), no);
        assertRefused(call("listDirectory", id, "/home/none"), no);
        assertRefused(call("uploadFile", id, local("x"), "/none/x.txt"), "553 Could not create file.");
        assertRefused(call("getStat", id, "/home/none"), "File not found.");
        assertRefused(call("deleteFile", id, "/home/a\r\nDELE /home/keep.txt"), "line break");
        assertTrue(new File(home, "keep.txt").exists());
    }

    @Test
    public void tellsFoldersFromFiles() throws Exception {
        String id = (String) wait(connect("ftp", "right"));
        assertTrue(new File(home, "empty").mkdir());
        assertTrue(new File(home, "[id]").mkdir());
        write("[id]/page.js", "12345");
        JSONObject folder = (JSONObject) wait(call("getStat", id, "/home/[id]"));
        assertTrue(folder.toString(), folder.getBoolean("isDirectory"));
        assertEquals("[id]", folder.getString("name"));
        JSONObject file = (JSONObject) wait(call("getStat", id, "/home/[id]/page.js"));
        assertTrue(file.toString(), file.getBoolean("isFile") && file.getBoolean("canWrite"));
        assertEquals(5, file.getLong("length"));
        assertEquals(1, wait(call("exists", id, "/home/empty")));
        assertEquals(1, wait(call("exists", id, "/")));
        assertEquals(0, wait(call("exists", id, "/home/none")));
        assertEquals("/home", wait(call("getWorkingDirectory", id)));
        // A folder with nothing in it was renamed back before.
        wait(call("rename", id, "/home/empty", "/home/new"));
        assertTrue(new File(home, "new").isDirectory());
    }

    @Test
    public void aLinkIsDeletedAndNotWhatItLeadsTo() throws Exception {
        String id = (String) wait(connect("ftp", "right"));
        File real = new File(home, "real");
        assertTrue(real.mkdir());
        write("real/work.txt", "work");
        Files.createSymbolicLink(new File(home, "link").toPath(), real.toPath());
        JSONArray list = (JSONArray) wait(call("listDirectory", id, "/home"));
        JSONObject link = null;
        for (int i = 0; i < list.length(); i++) {
            if (list.getJSONObject(i).getString("name").equals("link")) link = list.getJSONObject(i);
        }
        assertNotNull(link);
        assertTrue(link.getBoolean("isLink") && link.getBoolean("isDirectory"));
        assertEquals("/home/link", link.getString("url"));
        wait(call("deleteDirectory", id, "/home/link"));
        assertFalse(Files.isSymbolicLink(new File(home, "link").toPath()));
        assertTrue(new File(real, "work.txt").exists());
    }

    @Test
    public void namesInOtherLettersStayWhole() throws Exception {
        String id = (String) wait(connect("ftp", "right"));
        wait(call("uploadFile", id, local("salam"), "/home/اردو é.txt"));
        assertArrayEquals(new String[] { "اردو é.txt" }, home.list());
        JSONArray list = (JSONArray) wait(call("listDirectory", id, "/home"));
        assertEquals("اردو é.txt", list.getJSONObject(0).getString("name"));
    }

    @Test
    public void operationsAtTheSameTimeDoNotMixTheirAnswers() throws Exception {
        String id = (String) wait(connect("ftp", "right"));
        List<CompletableFuture<Object>> all = new ArrayList<>();
        for (int i = 0; i < 20; i++) write("file" + i, "x".repeat(i));
        for (int i = 0; i < 20; i++) all.add(call("getStat", id, "/home/file" + i));
        for (int i = 0; i < 20; i++) {
            JSONObject stat = (JSONObject) wait(all.get(i));
            assertEquals("file" + i, stat.getString("name"));
            assertEquals(i, stat.getInt("length"));
        }
    }

    @Test
    public void connectsAgainAfterTheServerHungUp() throws Exception {
        String id = (String) wait(connect("ftp", "right"));
        write("a.txt", "here");
        server.hangUp();
        // The first one finds out, unless the connection was tried out before.
        call("sendNoOp", id).handle((value, error) -> null).get(20, TimeUnit.SECONDS);
        assertEquals("here", download(id, "/home/a.txt"));
    }

    @Test
    public void activeModeLetsTheServerConnect() throws Exception {
        String id = (String) wait(call("connect", "127.0.0.1", server.port(), "sam", "right", "active", "ftp"));
        write("a.txt", "active");
        assertEquals("active", download(id, "/home/a.txt"));
        assertTrue(heard(), heard().contains("PORT ") && !heard().contains("PASV"));
    }

    private CompletableFuture<Object> connect(String security, String password) {
        return call("connect", "127.0.0.1", server.port(), "sam", password, "passive", security);
    }

    private CompletableFuture<Object> call(String action, Object... values) {
        CompletableFuture<Object> answer = new CompletableFuture<>();
        ftp.execute(action, args(values), new Answer(answer));
        return answer;
    }

    private static JSONArray args(Object... values) {
        return new JSONArray(Arrays.asList(values));
    }

    private String download(String id, String path) throws Exception {
        File copy = new File(folder.getRoot(), "copy");
        wait(call("downloadFile", id, path, copy.toURI().toString()));
        return new String(Files.readAllBytes(copy.toPath()));
    }

    private String local(String text) throws Exception {
        File file = folder.newFile();
        Files.write(file.toPath(), text.getBytes());
        return file.toURI().toString();
    }

    private void write(String name, String text) throws Exception {
        Files.write(new File(home, name).toPath(), text.getBytes());
    }

    private String heard() {
        return String.join("\n", server.heard);
    }

    /** The text of the question Kite asks. */
    private static String message() throws Exception {
        for (int i = 0; i < 200; i++) {
            shadowOf(Looper.getMainLooper()).idle();
            AlertDialog dialog = ShadowAlertDialog.getLatestAlertDialog();
            if (dialog != null) return shadowOf(dialog).getMessage().toString();
            Thread.sleep(50);
        }
        throw new AssertionError("Kite did not ask");
    }

    private static void press(int button) {
        ShadowAlertDialog.getLatestAlertDialog().getButton(button).performClick();
        shadowOf(Looper.getMainLooper()).idle();
    }

    private static Object wait(CompletableFuture<Object> answer) throws Exception {
        return answer.get(20, TimeUnit.SECONDS);
    }

    private static void assertRefused(CompletableFuture<Object> answer, String why) {
        try {
            fail("Kite says it worked: " + wait(answer));
        } catch (Exception error) {
            assertTrue(error.getMessage(), error.getMessage().contains(why));
            assertTrue(error.getMessage(), error.getMessage().contains("\"nonRetryable\":true"));
        }
    }

    private final class Answer extends Callback {

        private final CompletableFuture<Object> answer;

        Answer(CompletableFuture<Object> answer) {
            super(1, view);
            this.answer = answer;
        }

        @Override
        public synchronized void sendPayload(Payload payload) {
            try {
                JSONObject reply = payload.toJSON(1, 0);
                if (reply.getInt("type") == 0) answer.complete(reply.get("data"));
                else answer.completeExceptionally(new Exception(reply.get("data").toString().replace("\\/", "/")));
            } catch (Exception error) {
                answer.completeExceptionally(error);
            }
        }
    }
}
