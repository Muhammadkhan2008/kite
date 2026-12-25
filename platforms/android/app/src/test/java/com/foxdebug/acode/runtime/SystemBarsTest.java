package com.foxdebug.acode.runtime;

import static android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
import static android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS;
import static org.junit.Assert.*;

import android.graphics.Color;
import android.os.Looper;
import android.view.Window;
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
import org.robolectric.util.ReflectionHelpers;

/** The clock and Android's own buttons can be seen on the theme's color. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 30)
public class SystemBarsTest {

    private static final int BOTH = APPEARANCE_LIGHT_STATUS_BARS | APPEARANCE_LIGHT_NAVIGATION_BARS;

    @Rule
    public final ClosedPages closedPages = new ClosedPages();

    private final Thread.UncaughtExceptionHandler handler = Thread.getDefaultUncaughtExceptionHandler();
    private ActivityController<MainActivity> controller;
    private Window window;

    @Before
    public void start() {
        controller = Robolectric.buildActivity(MainActivity.class).setup();
        window = controller.get().getWindow();
        settle();
    }

    @After
    public void end() {
        controller.close();
        Thread.setDefaultUncaughtExceptionHandler(handler);
    }

    @Test
    public void bothBarsHaveDarkIconsOnALightTheme() throws Exception {
        paint("#f4f3ef");
        assertEquals(BOTH, icons());
        paint("#929190");
        assertEquals(BOTH, icons());
        paint("#232936");
        assertEquals(0, icons());
        paint("#f4f3ef");
        assertEquals(BOTH, icons());

        controller.pause().resume();
        settle();
        assertEquals(BOTH, icons());
    }

    /** The start screen is dark: the last theme's light bars would stand around it. */
    @Test
    public void theStartScreenKeepsItsOwnBars() throws Exception {
        int splash = window.getNavigationBarColor();
        paint("#f4f3ef");
        assertEquals(Color.parseColor("#f4f3ef"), window.getNavigationBarColor());

        controller.close();
        start();
        assertEquals(splash, window.getNavigationBarColor());
        assertEquals(splash, window.getStatusBarColor());
        assertEquals(0, icons());
        controller.pause().resume();
        settle();
        assertEquals(splash, window.getNavigationBarColor());
        paint("#f4f3ef");
        assertEquals(BOTH, icons());
    }

    /** What Android's window manager is told, whichever of the two ways was used to say it. */
    private int icons() {
        Object root = ReflectionHelpers.callInstanceMethod(window.getDecorView(), "getViewRootImpl");
        Object attributes = ReflectionHelpers.getField(root, "mWindowAttributes");
        Object flags = ReflectionHelpers.getField(attributes, "insetsFlags");
        return ReflectionHelpers.<Integer>getField(flags, "appearance") & BOTH;
    }

    private void paint(String color) throws Exception {
        AppWebView page = (AppWebView) controller.get().getContentView().getChildAt(0);
        JSONArray theme = new JSONArray().put(color).put(new JSONObject());
        assertTrue(page.getBridge().getService(ServiceName.SYSTEM).execute("set-ui-theme", theme, new Callback(1, page)));
        settle();
    }

    private static void settle() {
        Shadows.shadowOf(Looper.getMainLooper()).idle();
    }
}
