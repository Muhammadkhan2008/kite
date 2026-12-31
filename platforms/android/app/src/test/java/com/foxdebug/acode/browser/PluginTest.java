package com.foxdebug.acode.browser;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.content.Intent;
import com.foxdebug.acode.MainActivity;
import com.foxdebug.acode.runtime.BaseWebActivity;
import com.foxdebug.acode.runtime.BridgeContext;
import com.foxdebug.acode.runtime.Callback;
import com.foxdebug.acode.runtime.ClosedPages;
import com.foxdebug.acode.runtime.webview.AppWebView;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Rule;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 29)
public class PluginTest {

    @Rule
    public final ClosedPages closedPages = new ClosedPages();

    @Test
    @SuppressWarnings("unchecked")
    public void aNewPageTakesThePlaceOfTheOneBefore() throws Exception {
        Class<BaseWebActivity> type = (Class<BaseWebActivity>) (Class<?>) MainActivity.class;
        try (ActivityController<BaseWebActivity> controller = Robolectric.buildActivity(type).setup()) {
            BaseWebActivity activity = controller.get();
            AppWebView view = (AppWebView) activity.getContentView().getChildAt(0);
            Plugin plugin = new Plugin();
            plugin.initialize(new BridgeContext(view, activity));

            plugin.execute("open", new JSONArray().put("http://127.0.0.1:8000").put(new JSONObject()), new Callback(1, view));

            Intent started = shadowOf(activity).getNextStartedActivity();
            assertEquals("http://127.0.0.1:8000", started.getStringExtra("url"));
            assertTrue((started.getFlags() & Intent.FLAG_ACTIVITY_CLEAR_TOP) != 0);
        }
    }
}
