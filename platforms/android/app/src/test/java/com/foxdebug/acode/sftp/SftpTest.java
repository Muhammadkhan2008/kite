package com.foxdebug.acode.sftp;

import static com.foxdebug.acode.sftp.TestSshServer.path;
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
import java.io.IOException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONException;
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

/** The service as the page uses it, against an SSH server. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 29)
public class SftpTest {

    @Rule
    public final ClosedPages closedPages = new ClosedPages();

    @Rule
    public TemporaryFolder folder = new TemporaryFolder();

    private final Sftp sftp = new Sftp() {
        @Override
        SftpSecurityStore openStore() {
            return new MemoryStore();
        }
    };
    private TestSshServer server;
    private ActivityController<BaseWebActivity> controller;
    private AppWebView view;
    private File home;

    @Before
    @SuppressWarnings("unchecked")
    public void start() throws Exception {
        Class<BaseWebActivity> activity = (Class<BaseWebActivity>) (Class<?>) MainActivity.class;
        controller = Robolectric.buildActivity(activity).setup();
        view = (AppWebView) controller.get().getContentView().getChildAt(0);
        sftp.initialize(new BridgeContext(view, controller.get()));
        home = folder.newFolder("home");
        server = new TestSshServer();
    }

    @After
    public void stop() throws Exception {
        sftp.onDestroy();
        server.close();
        controller.close();
    }

    @Test
    public void deletesALinkAndNotWhatItLeadsTo() throws Exception {
        connect();
        write("releases/5/index.php", "work of a year");
        link("current", "releases/5");
        CompletableFuture<Object> deleting = call("rm", path(new File(home, "current")), true, true);
        deleting.handle((value, error) -> null).get(20, TimeUnit.SECONDS);
        assertTrue("the release is still there", new File(home, "releases/5/index.php").exists());
        wait(deleting);
        assertFalse(Files.isSymbolicLink(new File(home, "current").toPath()));
    }

    @Test
    public void deletesAFolderButNotWhatItsLinksLeadTo() throws Exception {
        connect();
        write("keep/work.txt", "work");
        write("old/a/b.txt", "b");
        link("old/link", "../keep");
        link("old/broken", "nowhere");
        wait(call("rm", path(new File(home, "old")), true, true));
        assertFalse(new File(home, "old").exists());
        assertTrue(new File(home, "keep/work.txt").exists());
    }

    @Test
    public void knowsWhereALinkLeads() throws Exception {
        connect();
        write("site/releases/5/index.php", "x");
        write("site/shared.txt", "12345");
        link("site/current", "releases/5");
        link("site/text", "shared.txt");
        link("site/broken", "nowhere");
        Map<String, JSONObject> entries = list("site");
        assertTrue(entries.toString(), entries.get("current").getBoolean("isDirectory"));
        assertTrue(entries.get("current").getBoolean("isLink"));
        assertEquals(path(new File(home, "site/releases/5")), entries.get("current").getString("linkTarget"));
        assertTrue(entries.get("text").getBoolean("isFile"));
        // A broken link is still something the user may want to delete.
        assertTrue(entries.get("broken").getBoolean("isLink"));
        JSONObject stat = stat("site/current");
        assertTrue(stat.toString(), stat.getBoolean("isDirectory") && stat.getBoolean("isLink"));
    }

    @Test
    public void keepsEveryNameAsItIs() throws Exception {
        connect();
        String[] names = { "a+b.txt", "100%.txt", "50%25 off.txt", "\"quoted\" `x`.txt", "back\\slash.txt", "اردو é.txt", "#1 [id] ?.txt" };
        for (String name : names) {
            String path = path(home) + "/" + name;
            wait(call("createFile", path, name));
            assertEquals(name, read(name));
            JSONObject stat = stat(name);
            assertTrue(name + stat, stat.getBoolean("exists") && stat.getBoolean("isFile"));
            assertEquals(name, stat.getString("name"));
            assertTrue(name, list("").containsKey(name));
            wait(call("rename", path, path + ".new"));
            wait(call("rm", path + ".new", false, false));
        }
        assertEquals(0, home.list().length);
    }

    @Test
    public void neverRenamesOverOrIntoSomethingElse() throws Exception {
        connect();
        write("draft.txt", "draft");
        write("final.txt", "final");
        write("docs/readme.txt", "readme");
        String draft = path(new File(home, "draft.txt"));
        assertRefused(call("rename", draft, path(new File(home, "final.txt"))), "already exists");
        assertRefused(call("rename", draft, path(new File(home, "docs"))), "already exists");
        assertEquals("draft", read("draft.txt"));
        assertEquals("final", read("final.txt"));
        assertArrayEquals(new String[] { "readme.txt" }, new File(home, "docs").list());
        wait(call("rename", draft, path(new File(home, "docs/draft.txt"))));
        assertEquals("draft", read("docs/draft.txt"));
        assertRefused(call("createFile", path(new File(home, "docs")), "x"), "already exists");
    }

    @Test
    public void tellsWhenAFileChangedAsANumber() throws Exception {
        connect();
        write("a.txt", "12345");
        assertTrue(new File(home, "a.txt").setLastModified(1_700_000_000_000L));
        assertEquals(1_700_000_000_000L, stat("a.txt").get("lastModified"));
        assertEquals(1_700_000_000_000L, list("").get("a.txt").get("lastModified"));
        assertEquals(5, stat("a.txt").getLong("length"));
        assertFalse(stat("none.txt").getBoolean("exists"));
    }

    @Test
    public void aNewConnectionDoesNotCutATransfer() throws Exception {
        connect();
        byte[] large = new byte[20_000_000];
        new Random(1).nextBytes(large);
        Files.write(new File(home, "large.bin").toPath(), large);
        File copy = folder.newFile();
        CompletableFuture<Object> download = call("getFile", path(new File(home, "large.bin")), copy.toURI().toString());
        Thread.sleep(60);
        wait(call("connectUsingProfile", "profile-other"));
        wait(download);
        assertArrayEquals(large, Files.readAllBytes(copy.toPath()));
    }

    @Test
    public void operationsAtTheSameTimeDoNotMixTheirAnswers() throws Exception {
        connect();
        for (int i = 0; i < 20; i++) write("file" + i, "x".repeat(i));
        List<CompletableFuture<Object>> all = new ArrayList<>();
        for (int i = 0; i < 20; i++) all.add(call("stat", path(new File(home, "file" + i))));
        for (int i = 0; i < 20; i++) {
            assertEquals(i, ((JSONObject) wait(all.get(i))).getInt("length"));
        }
    }

    @Test
    public void connectsWhenTheServerHungUpWhileTheUserReadTheFingerprint() throws Exception {
        CompletableFuture<Object> connecting = call("connectUsingProfile", "profile-one");
        press(connecting, server::hangUp);
        wait(connecting);
        assertEquals("profile-one", wait(call("isConnected")));
    }

    @Test
    public void theTimeLimitIsNotForTheUserWhoReadsTheFingerprint() throws Exception {
        CompletableFuture<Object> connecting = call("connectUsingProfile", "profile-one", "slow", 1000);
        press(connecting, () -> pause(2500));
        wait(connecting);
        assertEquals("profile-one", wait(call("isConnected")));
    }

    @Test
    public void aServerThatIsRefusedLateStaysRefused() throws Exception {
        CompletableFuture<Object> connecting = call("connectUsingProfile", "profile-one", "slow", 1000);
        press(connecting, () -> pause(2500), AlertDialog.BUTTON_NEGATIVE);
        assertRefused(connecting, "HOST_KEY_REJECTED");
        assertEquals(0, wait(call("isConnected")));
    }

    @Test
    public void noticesThatTheServerHungUp() throws Exception {
        connect();
        assertEquals("profile-one", wait(call("isConnected")));
        write("a.txt", "here");
        server.hangUp();
        // The first one finds out, unless the connection was tried out before.
        call("stat", path(new File(home, "a.txt"))).handle((value, error) -> null).get(20, TimeUnit.SECONDS);
        assertEquals(0, wait(call("isConnected")));
        wait(call("connectUsingProfile", "profile-one"));
        assertTrue(stat("a.txt").getBoolean("exists"));
    }

    @Test
    public void doesNotWaitForeverForASilentServer() throws Exception {
        sftp.maxSilence = 1500;
        connect();
        write("a.txt", "here");
        File large = folder.newFile();
        Files.write(large.toPath(), new byte[30_000_000]);
        for (Object[] work : new Object[][] {
            { "stat", path(new File(home, "a.txt")) },
            { "putFile", path(new File(home, "large.bin")), large.toURI().toString() },
        }) {
            server.isSilent = true;
            Object[] values = Arrays.copyOfRange(work, 1, work.length);
            assertRefused(call((String) work[0], values), "connection was interrupted");
            server.isSilent = false;
            assertEquals(0, wait(call("isConnected")));
            wait(call("connectUsingProfile", "profile-one"));
            assertTrue(stat("a.txt").getBoolean("exists"));
        }
    }

    @Test
    public void uploadsAndDownloads() throws Exception {
        connect();
        File local = folder.newFile();
        Files.write(local.toPath(), "سلام".getBytes("UTF-8"));
        String remote = path(new File(home, "a b.txt"));
        wait(call("putFile", remote, local.toURI().toString()));
        assertEquals("سلام", read("a b.txt"));
        assertRefused(call("putFile", path(new File(home, "none/a.txt")), local.toURI().toString()), "");
        assertRefused(call("getFile", path(new File(home, "none.txt")), local.toURI().toString()), "");
        assertTrue(stat("a b.txt").getBoolean("exists"));
    }

    private void connect() throws Exception {
        CompletableFuture<Object> connecting = call("connectUsingProfile", "profile-one");
        press(connecting);
        wait(connecting);
    }

    /** Trusts the server, which is unknown at first. */
    private void press(CompletableFuture<Object> connecting) throws Exception {
        press(connecting, () -> {});
    }

    private void press(CompletableFuture<Object> connecting, Runnable whileReading) throws Exception {
        press(connecting, whileReading, AlertDialog.BUTTON_POSITIVE);
    }

    private void press(CompletableFuture<Object> connecting, Runnable whileReading, int button) throws Exception {
        long end = System.currentTimeMillis() + 20000;
        while (System.currentTimeMillis() < end && !connecting.isDone()) {
            shadowOf(Looper.getMainLooper()).idle();
            AlertDialog dialog = ShadowAlertDialog.getLatestAlertDialog();
            if (dialog != null && dialog.isShowing()) {
                whileReading.run();
                dialog.getButton(button).performClick();
                shadowOf(Looper.getMainLooper()).idle();
                return;
            }
            Thread.sleep(20);
        }
    }

    private static void pause(long milliseconds) {
        try {
            Thread.sleep(milliseconds);
        } catch (InterruptedException e) {
            throw new IllegalStateException(e);
        }
    }

    private CompletableFuture<Object> call(String action, Object... values) {
        CompletableFuture<Object> answer = new CompletableFuture<>();
        sftp.execute(action, new JSONArray(Arrays.asList(values)), new Answer(answer));
        return answer;
    }

    private Map<String, JSONObject> list(String name) throws Exception {
        JSONArray entries = (JSONArray) wait(call("lsDir", path(new File(home, name))));
        Map<String, JSONObject> byName = new HashMap<>();
        for (int i = 0; i < entries.length(); i++) {
            JSONObject entry = entries.getJSONObject(i);
            byName.put(entry.getString("name"), entry);
        }
        return byName;
    }

    private JSONObject stat(String name) throws Exception {
        return (JSONObject) wait(call("stat", path(home) + "/" + name));
    }

    private void write(String name, String text) throws Exception {
        File file = new File(home, name);
        file.getParentFile().mkdirs();
        Files.write(file.toPath(), text.getBytes());
    }

    @Test
    public void runsCommandsOverOneConnection() throws Exception {
        trust();
        Events first = run("sh -c 'echo one; echo two >&2; exit 3'");
        first.end();
        assertTrue(first.text(), first.text().contains("one") && first.text().contains("two"));
        assertEquals(3, first.last().getInt("exitCode"));
        Events slow = run("sh -c 'echo started; sleep 20; echo late'");
        slow.until("started");
        Events other = run("echo other");
        other.end();
        assertEquals("other\n", other.text());
        assertEquals(1, server.sessions());
        wait(call("stopRun", slow.id()));
        slow.end();
        assertFalse(slow.text().contains("late"));
    }

    @Test
    public void connectsAgainWhenTheServerHungUp() throws Exception {
        trust();
        run("echo a").end();
        server.hangUp();
        Events again = run("echo b");
        again.end();
        assertEquals("b\n", again.text());
    }

    @Test
    public void aCommandEndsWhenTheNetworkIsGone() throws Exception {
        trust();
        sftp.maxSilence = 1500;
        Events lost = run("sh -c 'echo started; sleep 20'");
        lost.until("started");
        server.isSilent = true;
        lost.end();
        assertFalse(lost.last().has("exitCode"));
        server.isSilent = false;
        Events again = run("echo b");
        again.end();
        assertEquals("b\n", again.text());
    }

    @Test
    public void closesTheConnectionForCommandsAfterAWhile() throws Exception {
        trust();
        sftp.commands.idle = 300;
        run("echo a").end();
        long end = System.currentTimeMillis() + 10000;
        while (server.sessions() > 0 && System.currentTimeMillis() < end) Thread.sleep(50);
        assertEquals(0, server.sessions());
    }

    @Test
    public void aTunnelShowsAPortOfTheServer() throws Exception {
        trust();
        sftp.commands.idle = 300;
        try (ServerSocket site = new ServerSocket(0, 50, InetAddress.getLoopbackAddress())) {
            answerHello(site);
            // The site has its number on this computer already.
            int port = (Integer) wait(call("openTunnel", "profile-1", site.getLocalPort()));
            assertNotEquals(site.getLocalPort(), port);
            assertEquals("hello", hearFrom(port));
            assertEquals(port, wait(call("openTunnel", "profile-1", site.getLocalPort())));
            Thread.sleep(1000);
            assertEquals("it stays while nobody uses it", "hello", hearFrom(port));
            server.hangUp();
            Thread.sleep(300);
            assertEquals(port, wait(call("openTunnel", "profile-1", site.getLocalPort())));
            assertEquals("hello", hearFrom(port));
            wait(call("closeTunnel", "profile-1", site.getLocalPort()));
            assertThrows(IOException.class, () -> hearFrom(port));
        }
        long end = System.currentTimeMillis() + 10000;
        while (server.sessions() > 0 && System.currentTimeMillis() < end) Thread.sleep(50);
        assertEquals("the connection ends after the last tunnel", 0, server.sessions());
    }

    private static void answerHello(ServerSocket site) {
        Thread thread = new Thread(() -> {
            while (true) {
                try (Socket guest = site.accept()) {
                    guest.getOutputStream().write("hello".getBytes());
                } catch (IOException closed) {
                    return;
                }
            }
        });
        thread.setDaemon(true);
        thread.start();
    }

    private static String hearFrom(int port) throws IOException {
        try (Socket phone = new Socket("127.0.0.1", port)) {
            phone.setSoTimeout(10000);
            return new String(phone.getInputStream().readAllBytes());
        }
    }

    private String read(String name) throws Exception {
        return new String(Files.readAllBytes(new File(home, name).toPath()), "UTF-8");
    }

    private void link(String name, String target) throws Exception {
        Files.createSymbolicLink(new File(home, name).toPath(), new File(target).toPath());
    }

    private static Object wait(CompletableFuture<Object> answer) throws Exception {
        long end = System.currentTimeMillis() + 30000;
        while (!answer.isDone() && System.currentTimeMillis() < end) {
            shadowOf(Looper.getMainLooper()).idle();
            Thread.sleep(5);
        }
        return answer.get(1, TimeUnit.SECONDS);
    }

    private static void assertRefused(CompletableFuture<Object> answer, String reason) throws Exception {
        try {
            fail("It answered " + wait(answer));
        } catch (ExecutionException e) {
            assertTrue(e.getCause().getMessage(), e.getCause().getMessage().contains(reason));
        }
    }

    /** Reads what the page gets. */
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
                if (reply.getInt("type") == 0) answer.complete(reply.opt("data"));
                else answer.completeExceptionally(new Exception(reply.get("data").toString().replace("\\/", "/")));
            } catch (Exception error) {
                answer.completeExceptionally(error);
            }
        }
    }

    /** The user trusted the server when it was added. */
    private void trust() throws Exception {
        connect();
        wait(call("close"));
        long end = System.currentTimeMillis() + 10000;
        while (server.sessions() > 0 && System.currentTimeMillis() < end) Thread.sleep(20);
    }

    private Events run(String command) throws Exception {
        Events events = new Events();
        sftp.execute("runUsingProfile", new JSONArray(Arrays.asList("profile-1", command)), events);
        return events;
    }

    /** What a running command tells the page. */
    private final class Events extends Callback {

        private final List<JSONObject> list = new ArrayList<>();
        private boolean isEnded;

        Events() {
            super(2, view);
        }

        @Override
        public synchronized void sendPayload(Payload payload) {
            try {
                list.add(payload.toJSON(1, 0).getJSONObject("data"));
                isEnded = !payload.getKeepCallback();
            } catch (JSONException error) {
                isEnded = true;
            }
        }

        synchronized JSONObject last() {
            return list.get(list.size() - 1);
        }

        synchronized boolean isEnded() {
            return isEnded;
        }

        synchronized String id() throws JSONException {
            for (JSONObject event : list) if (event.has("sessionId")) return event.getString("sessionId");
            throw new AssertionError("not ready: " + list);
        }

        synchronized String text() throws JSONException {
            StringBuilder text = new StringBuilder();
            for (JSONObject event : list) {
                if (!event.getString("type").equals("data")) continue;
                text.append(new String(java.util.Base64.getDecoder().decode(event.getString("data"))));
            }
            return text.toString();
        }

        void until(String words) throws Exception {
            long end = System.currentTimeMillis() + 20000;
            while (!text().contains(words) && System.currentTimeMillis() < end) idle();
            assertTrue(list.toString(), text().contains(words));
            while (System.currentTimeMillis() < end && !list.toString().contains("sessionId")) idle();
        }

        void end() throws Exception {
            long end = System.currentTimeMillis() + 20000;
            while (!isEnded() && System.currentTimeMillis() < end) idle();
            assertTrue("It did not end: " + list, isEnded());
        }

        private void idle() throws Exception {
            shadowOf(Looper.getMainLooper()).idle();
            Thread.sleep(5);
        }
    }

    /** Two profiles for the same server; Android's key store is not here. */
    private final class MemoryStore extends SftpSecurityStore {

        private final Map<String, JSONObject> hosts = new HashMap<>();

        MemoryStore() {
            super(null, null);
        }

        @Override
        synchronized JSONObject getProfile(String id) throws JSONException {
            return new JSONObject()
                .put("hostname", "127.0.0.1")
                .put("port", server.port())
                .put("username", "sam")
                .put("password", "right");
        }

        @Override
        synchronized JSONObject getKnownHost(String host) {
            return hosts.get(host);
        }

        @Override
        synchronized void trustHost(String host, String algorithm, String fingerprint, String key) throws JSONException {
            hosts.put(host, new JSONObject().put("fingerprint", fingerprint).put("publicKey", key));
        }
    }
}
