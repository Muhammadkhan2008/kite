package com.foxdebug.acode.runtime;

import static org.junit.Assert.*;

import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.LayerDrawable;
import android.os.Looper;
import android.widget.FrameLayout;
import com.foxdebug.acode.MainActivity;
import com.foxdebug.acode.runtime.webview.AppWebView;
import org.json.JSONArray;
import org.json.JSONObject;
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

/** What is seen between Android's splash screen and the page. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 29)
public class SplashTest {

    private static final int SPLASH = Color.parseColor("#232936");

    @Rule
    public final ClosedPages closedPages = new ClosedPages();

    private final Thread.UncaughtExceptionHandler handler = Thread.getDefaultUncaughtExceptionHandler();
    private ActivityController<MainActivity> controller;
    private FrameLayout content;
    private AppWebView page;
    private ShadowWebView shadow;

    @Before
    public void start() {
        controller = Robolectric.buildActivity(MainActivity.class).create().start().resume();
        content = controller.get().getContentView();
        page = (AppWebView) content.getChildAt(0);
        shadow = Shadows.shadowOf(page);
    }

    @After
    public void end() {
        controller.close();
        Thread.setDefaultUncaughtExceptionHandler(handler);
    }

    @Test
    public void theKiteStaysUntilThePageIsDrawn() {
        assertEquals(Color.TRANSPARENT, shadow.getBackgroundColor());
        LayerDrawable splash = (LayerDrawable) content.getBackground();
        assertEquals(SPLASH, ((ColorDrawable) splash.getDrawable(0)).getColor());
        assertEquals(2, splash.getNumberOfLayers());
        assertEquals(SPLASH, controller.get().getWindow().getStatusBarColor());
        assertEquals(SPLASH, controller.get().getWindow().getNavigationBarColor());

        shadow.getWebViewClient().onPageCommitVisible(page, "https://localhost/index.html");
        assertNull(content.getBackground());
        assertEquals(SPLASH, shadow.getBackgroundColor());
    }

    @Test
    public void theThemeIsBehindThePageAfterwards() throws Exception {
        shadow.getWebViewClient().onPageCommitVisible(page, "https://localhost/index.html");
        Service system = page.getBridge().getService(ServiceName.SYSTEM);
        JSONArray theme = new JSONArray().put("#f4f3ef").put(new JSONObject());
        assertTrue(system.execute("set-ui-theme", theme, new Callback(1, page)));
        Shadows.shadowOf(Looper.getMainLooper()).idle();
        assertEquals(Color.parseColor("#f4f3ef"), shadow.getBackgroundColor());
    }
}
