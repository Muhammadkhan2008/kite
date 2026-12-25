package com.foxdebug.acode.runtime;

import static org.junit.Assert.*;

import android.os.Looper;
import com.foxdebug.acode.MainActivity;
import com.foxdebug.acode.runtime.webview.AppWebView;
import java.util.concurrent.TimeUnit;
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

/** A slow phone tells of a page's start after the page made its first calls. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 29)
public class EarlyCallsTest {

    @Rule
    public final ClosedPages closedPages = new ClosedPages();

    private ActivityController<MainActivity> controller;
    private AppWebView view;
    private Bridge bridge;

    @Before
    public void start() {
        controller = Robolectric.buildActivity(MainActivity.class).setup();
        view = (AppWebView) controller.get().getContentView().getChildAt(0);
        bridge = view.getBridge();
    }

    @After
    public void stop() {
        controller.close();
    }

    @Test
    public void answersWhatThePageAskedBeforeItsStartWasKnown() throws Exception {
        ask(bridge.keyForNextPage(), 7);
        pageStarted();
        assertTrue(lastAnswer().contains("\"id\":7,"));
    }

    @Test
    public void anAnswerIsNoErrorInAPageThatStillLoads() throws Exception {
        ask(bridge.keyForNextPage(), 7);
        assertTrue(lastAnswer().startsWith("window.Android.callback && "));
    }

    @Test
    public void aReloadedPageGetsItsOwnAnswersOnly() throws Exception {
        String old = bridge.keyForNextPage();
        ask(old, 1);
        assertTrue(lastAnswer().contains("\"id\":1,"));
        Callback late = new Callback(2, view);

        ask(bridge.keyForNextPage(), 3);
        pageStarted();
        assertTrue(lastAnswer().contains("\"id\":3,"));

        late.success("for the page that is gone");
        ask(old, 4);
        assertEquals("null", lastAnswer());
    }

    @Test
    public void whatTheOldPageAskedLastIsStillDone() throws Exception {
        String old = bridge.keyForNextPage();
        String next = bridge.keyForNextPage();
        // The old page writes its text while the new one is being fetched.
        ask(old, 5);
        assertTrue(lastAnswer().contains("\"id\":5,"));
        ask(next, 1);
        assertTrue(lastAnswer().contains("\"id\":1,"));
    }

    private void ask(String key, long id) {
        assertTrue(bridge.exec(key, "Device", "getDeviceInfo", "[]", id));
    }

    private void pageStarted() {
        Shadows.shadowOf(view).getWebViewClient().onPageStarted(view, "https://localhost/index.html", null);
    }

    /** What came back since the last time this was asked. */
    private String lastAnswer() throws Exception {
        view.evaluateJavascript(null, null);
        Shadows.shadowOf(Looper.getMainLooper()).idle();
        RuntimeBaseApplication.getThreadPoolSingle().submit(() -> {}).get(5, TimeUnit.SECONDS);
        Shadows.shadowOf(Looper.getMainLooper()).idle();
        return String.valueOf(Shadows.shadowOf(view).getLastEvaluatedJavascript());
    }
}
