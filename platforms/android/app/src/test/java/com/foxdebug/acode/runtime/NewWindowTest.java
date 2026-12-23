package com.foxdebug.acode.runtime;

import static org.junit.Assert.*;

import android.content.res.Configuration;
import android.os.Looper;
import android.view.View;
import android.webkit.ValueCallback;
import com.foxdebug.acode.MainActivity;
import com.foxdebug.acode.runtime.webview.AppWebView;
import java.net.ServerSocket;
import java.time.Duration;
import org.json.JSONArray;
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
import org.robolectric.shadows.ShadowWebView;

/** What happens to the page when its window goes. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 29)
public class NewWindowTest {

    @Rule
    public final ClosedPages closedPages = new ClosedPages();

    private final Thread.UncaughtExceptionHandler handler = Thread.getDefaultUncaughtExceptionHandler();
    private ActivityController<MainActivity> controller;

    @Before
    public void start() {
        controller = Robolectric.buildActivity(MainActivity.class).create().start().resume();
    }

    @After
    public void end() {
        controller.close();
        Thread.setDefaultUncaughtExceptionHandler(handler);
    }

    @Test
    public void staysForSizesLanguagesAndSimCards() {
        MainActivity activity = controller.get();
        AppWebView page = page();
        Configuration changed = new Configuration(activity.getResources().getConfiguration());
        changed.fontScale = 1.3f;
        changed.densityDpi += 80;
        changed.mcc = 410;
        changed.mnc = 7;
        changed.touchscreen = Configuration.TOUCHSCREEN_NOTOUCH;
        changed.setLocale(new java.util.Locale("ur", "PK"));
        controller.configurationChange(changed);
        assertSame(activity, controller.get());
        assertSame(page, page());
        assertEquals(View.LAYOUT_DIRECTION_RTL, changed.getLayoutDirection());
        assertEquals(130, page.getSettings().getTextZoom());
    }

    @Test
    public void theNewPageWaitsUntilTheOldOneKeptItsText() {
        AppWebView old = page();
        controller.recreate();
        AppWebView next = page();
        assertNotSame(old, next);
        assertNull(next.getUrl());
        answer(old, "false");
        assertFalse(shadow(old).wasDestroyCalled());
        later(60);
        assertNull(next.getUrl());
        answer(old, "true");
        assertTrue(shadow(old).wasDestroyCalled());
        assertEquals("https://localhost/index.html", next.getUrl());
    }

    @Test
    public void aPageThatDoesNotAnswerHoldsNothingUp() {
        AppWebView old = page();
        controller.recreate();
        later(3100);
        assertTrue(shadow(old).wasDestroyCalled());
        assertEquals("https://localhost/index.html", page().getUrl());
    }

    @Test
    public void itsServersFreeTheirPorts() throws Exception {
        int port;
        try (ServerSocket free = new ServerSocket(0)) {
            port = free.getLocalPort();
        }
        AppWebView page = page();
        Service server = page.getBridge().getService(ServiceName.SERVER);
        assertTrue(server.execute("start", new JSONArray().put(port), new Callback(1, page)));
        assertThrows(java.net.BindException.class, () -> new ServerSocket(port).close());
        controller.pause().stop().destroy();
        answer(page, "true");
        new ServerSocket(port).close();
    }

    @Test
    public void leavingTheAppWaitsForTheTextToo() {
        AppWebView page = page();
        controller.get().finish();
        controller.pause().stop().destroy();
        answer(page, "false");
        assertFalse(shadow(page).wasDestroyCalled());
        later(60);
        answer(page, "true");
        assertTrue(shadow(page).wasDestroyCalled());
    }

    private AppWebView page() {
        return (AppWebView) controller.get().getContentView().getChildAt(0);
    }

    /** Plays the page: says whether it has kept its state. */
    private static void answer(AppWebView page, String kept) {
        assertEquals("window.stateKept !== false", shadow(page).getLastEvaluatedJavascript());
        ValueCallback<String> callback = shadow(page).getLastEvaluatedJavascriptCallback();
        callback.onReceiveValue(kept);
        Shadows.shadowOf(Looper.getMainLooper()).idle();
    }

    private static ShadowWebView shadow(AppWebView page) {
        return Shadows.shadowOf(page);
    }

    private static void later(long ms) {
        Shadows.shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(ms));
    }
}
