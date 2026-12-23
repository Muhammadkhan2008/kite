package com.foxdebug.acode.runtime;

import static org.junit.Assert.*;

import android.net.Uri;
import android.webkit.WebResourceRequest;
import com.foxdebug.acode.runtime.webview.AcodeWebViewClient;
import com.foxdebug.acode.runtime.webview.AppWebView;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Collections;
import java.util.Map;
import org.junit.After;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.Shadows;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;

/** Android shows the bridge object to every frame, so it must know the app. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 29)
public class BridgeAccessTest {

    @Rule
    public final ClosedPages closedPages = new ClosedPages();

    private ActivityController<BaseWebActivity> controller;
    private AppWebView view;
    private Bridge bridge;

    @Before
    @SuppressWarnings("unchecked")
    public void start() {
        controller = Robolectric.buildActivity(
            (Class<BaseWebActivity>) (Class<?>) com.foxdebug.acode.MainActivity.class
        ).setup();
        view = (AppWebView) controller.get().getContentView().getChildAt(0);
        bridge = view.getBridge();
    }

    @After
    public void stop() {
        controller.close();
    }

    @Test
    public void refusesCallsWithoutTheAppsSecret() {
        assertFalse(bridge.exec(null, "System", "getAndroidVersion", "[]", 1));
        assertFalse(bridge.exec("", "System", "getAndroidVersion", "[]", 1));
        String key = bridge.keyForNextPage();
        String secret = key.substring(key.indexOf('-') + 1);
        for (String wrong : new String[] {
            "1-" + secret.replace(secret.charAt(0), 'x'), "1-" + secret.substring(1), "1-", "1", "x-" + secret, secret,
        }) assertFalse(wrong, bridge.exec(wrong, "System", "getAndroidVersion", "[]", 1));
        assertTrue(bridge.exec(key, "System", "getAndroidVersion", "[]", 1));
    }

    @Test
    public void tellsTheSecretToTheAppsOwnDocumentOnly() throws Exception {
        String key = bridge.keyForNextPage();
        assertTrue(key.matches("[0-9]+-[0-9a-f]{48}"));
        // Tests run in platforms/android/app.
        Path page = Paths.get("../../../src/index.html");
        String html = new String(Files.readAllBytes(page), StandardCharsets.UTF_8);
        String served = AcodeWebViewClient.withKey(html, key);
        int meta = served.indexOf("<meta name=\"kite-bridge\" content=\"" + key + "\">");
        assertTrue(meta > 0 && meta < served.indexOf("<script"));
    }

    @Test
    public void opensWebPagesOutsideTheApp() {
        assertTrue(leavesTheApp("https://evil.example/", true));
        assertTrue(leavesTheApp("http://localhost/", true));
        assertTrue(leavesTheApp("https://localhost:8443/", true));
        assertFalse(leavesTheApp("https://localhost/index.html", true));
        assertFalse(leavesTheApp("https://evil.example/", false));
    }

    private boolean leavesTheApp(String url, boolean mainFrame) {
        return Shadows.shadowOf(view).getWebViewClient().shouldOverrideUrlLoading(view, new WebResourceRequest() {
            @Override public Uri getUrl() { return Uri.parse(url); }
            @Override public boolean isForMainFrame() { return mainFrame; }
            @Override public boolean isRedirect() { return false; }
            @Override public boolean hasGesture() { return true; }
            @Override public String getMethod() { return "GET"; }
            @Override public Map<String, String> getRequestHeaders() { return Collections.emptyMap(); }
        });
    }
}
