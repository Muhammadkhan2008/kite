package com.foxdebug.acode.runtime;

import static org.junit.Assert.*;

import android.os.Looper;
import com.foxdebug.acode.MainActivity;
import com.foxdebug.acode.runtime.webview.AppWebView;
import java.lang.ref.WeakReference;
import java.time.Duration;
import org.junit.Rule;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.Shadows;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 29)
public class BorrowedFontsTest {

    @Rule
    public final ClosedPages closedPages = new ClosedPages();

    /** WebView's connection to Google Play services ends with such an object. */
    @Test
    public void unusedObjectsGoSoonAfterTheStart() throws Exception {
        try (ActivityController<MainActivity> controller = Robolectric.buildActivity(MainActivity.class).setup()) {
            AppWebView view = (AppWebView) controller.get().getContentView().getChildAt(0);
            Shadows.shadowOf(view).getWebViewClient().onPageStarted(view, "https://localhost/index.html", null);
            WeakReference<Object> unused = new WeakReference<>(new Object());
            Shadows.shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(3100));
            for (int i = 0; i < 100 && unused.get() != null; i++) Thread.sleep(50);
            assertNull(unused.get());
        }
    }
}
