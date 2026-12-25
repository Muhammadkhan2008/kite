package com.foxdebug.acode.agent;

import static org.junit.Assert.*;

import android.app.KeyguardManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.content.Intent;
import android.os.Looper;
import com.foxdebug.acode.MainActivity;
import com.foxdebug.acode.runtime.Callback;
import com.foxdebug.acode.runtime.ClosedPages;
import com.foxdebug.acode.runtime.Payload;
import com.foxdebug.acode.runtime.Service;
import com.foxdebug.acode.runtime.ServiceName;
import com.foxdebug.acode.runtime.webview.AppWebView;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.Shadows;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.android.controller.ServiceController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowNotificationManager;
import org.robolectric.shadows.ShadowPowerManager;

/** The agent goes on while Kite is not on screen, and can be answered from there. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 29)
public class AgentWorkTest {

    @Rule
    public final ClosedPages closedPages = new ClosedPages();

    private final Thread.UncaughtExceptionHandler handler = Thread.getDefaultUncaughtExceptionHandler();
    private final List<JSONObject> answers = new ArrayList<>();
    private ActivityController<MainActivity> controller;
    private ServiceController<AgentService> service;
    private AppWebView page;
    private Service work;

    @Before
    public void start() throws Exception {
        controller = Robolectric.buildActivity(MainActivity.class).create().start().resume();
        page = (AppWebView) controller.get().getContentView().getChildAt(0);
        work = page.getBridge().getService(ServiceName.AGENT_WORK);
        work.execute("listen", new JSONArray(), new Callback(1, page) {
            @Override
            public void sendPayload(Payload payload) {
                assertTrue(payload.getKeepCallback());
                try {
                    answers.add(payload.toJSON(1, 1).getJSONObject("data"));
                } catch (org.json.JSONException exception) {
                    throw new AssertionError(exception);
                }
            }
        });
    }

    @After
    public void end() {
        if (service != null) AgentService.Companion.stop();
        controller.close();
        Thread.setDefaultUncaughtExceptionHandler(handler);
    }

    @Test
    public void staysAwakeWhileItWorksAndRestsWhileItWaits() throws Exception {
        begin("Read app.js");
        Notification shown = notices().getNotification(AgentNotices.WORK);
        assertEquals("Read app.js", shown.extras.getString(Notification.EXTRA_TEXT));
        assertTrue((shown.flags & Notification.FLAG_ONGOING_EVENT) != 0);
        assertEquals(AgentNotices.WORK_CHANNEL, shown.getGroup());
        assertTrue(ShadowPowerManager.getLatestWakeLock().isHeld());

        run("say", "Run npm test", true);
        assertEquals("Run npm test", notices().getNotification(AgentNotices.WORK).extras.getString(Notification.EXTRA_TEXT));
        assertFalse(ShadowPowerManager.getLatestWakeLock().isHeld());
        run("say", "Thinking", false);
        assertTrue(ShadowPowerManager.getLatestWakeLock().isHeld());

        run("stop");
        assertFalse(ShadowPowerManager.getLatestWakeLock().isHeld());
        assertTrue(Shadows.shadowOf(service.get()).isStoppedBySelf());
        assertTrue(Shadows.shadowOf(service.get()).isForegroundStopped());
    }

    /** Android ends an app whose foreground service never showed its notice. */
    @Test
    public void aTaskThatEndsAtOnceStillShowsItsNotice() throws Exception {
        run("start", "Working");
        run("stop");
        service = Robolectric.buildService(AgentService.class).create().startCommand(0, 1);
        assertEquals(AgentNotices.WORK, Shadows.shadowOf(service.get()).getLastForegroundNotificationId());
        assertTrue(Shadows.shadowOf(service.get()).isStoppedBySelf());
    }

    @Test
    public void aQuestionIsAnsweredFromItsNotice() throws Exception {
        run("ask", "q7", "The agent needs your OK", "Run npm install", new JSONArray(List.of("deny", "allow")));
        Notification question = notices().getNotification(AgentNotices.NEWS);
        assertEquals(2, question.actions.length);
        assertEquals(Notification.VISIBILITY_PRIVATE, question.visibility);
        assertNull(question.publicVersion.extras.getCharSequence(Notification.EXTRA_TEXT));

        tap(question.actions[1]);
        assertEquals("{\"choice\":\"allow\",\"question\":\"q7\"}", answers.get(0).toString());
        assertNull(notices().getNotification(AgentNotices.NEWS));

        run("ask", "q8", "The agent needs your OK", "Delete shop", new JSONArray(List.of("deny")));
        question = notices().getNotification(AgentNotices.NEWS);
        assertEquals(1, question.actions.length);
        assertEquals("Deny", question.actions[0].title);

        run("ask", "q9", "The agent needs your OK", "Access to the files", new JSONArray());
        assertNull(notices().getNotification(AgentNotices.NEWS).actions);
    }

    @Test
    public void aLockedPhoneAllowsNothingButCanDeny() throws Exception {
        run("ask", "q1", "The agent needs your OK", "Run npm install", new JSONArray(List.of("deny", "allow")));
        KeyguardManager lock = RuntimeEnvironment.getApplication().getSystemService(KeyguardManager.class);
        Shadows.shadowOf(lock).setIsDeviceLocked(true);
        Notification question = notices().getNotification(AgentNotices.NEWS);
        tap(question.actions[1]);
        assertTrue(answers.isEmpty());
        assertNotNull(notices().getNotification(AgentNotices.NEWS));
        tap(question.actions[0]);
        assertEquals("deny", answers.get(0).getString("choice"));
    }

    @Test
    public void aTapOnTheNoticeOpensTheChat() throws Exception {
        run("tell", "The agent is done", "Your shop is ready");
        Intent tapped = Shadows.shadowOf(notices().getNotification(AgentNotices.NEWS).contentIntent).getSavedIntent();
        assertEquals(MainActivity.class.getName(), tapped.getComponent().getClassName());
        controller.newIntent(tapped);
        assertEquals("open", answers.get(0).getString("choice"));
    }

    @Test
    public void closingKiteSaysThatTheTaskWasInterrupted() throws Exception {
        begin("Read app.js");
        service.get().onTaskRemoved(null);
        assertEquals("The agent was interrupted", notices().getNotification(AgentNotices.NEWS).extras.getString(Notification.EXTRA_TITLE));
        assertTrue(Shadows.shadowOf(service.get()).isStoppedBySelf());
        assertFalse(AgentService.Companion.isWanted());
        assertNull(notices().getNotification(AgentNotices.WORK));

        // The page lives a little longer than its place in the recent apps.
        run("say", "Thinking", false);
        assertNull(notices().getNotification(AgentNotices.WORK));
        assertFalse(ShadowPowerManager.getLatestWakeLock().isHeld());
    }

    private void begin(String text) throws Exception {
        run("start", text);
        Intent started = Shadows.shadowOf(controller.get().getApplication()).getNextStartedService();
        assertEquals(AgentService.class.getName(), started.getComponent().getClassName());
        service = Robolectric.buildService(AgentService.class, started).create().startCommand(0, 1);
    }

    private void run(String action, Object... args) throws Exception {
        JSONArray list = new JSONArray();
        for (Object arg : args) list.put(arg);
        assertTrue(work.execute(action, list, new Callback(2, page)));
        Shadows.shadowOf(Looper.getMainLooper()).idle();
    }

    private void tap(Notification.Action action) throws Exception {
        action.actionIntent.send();
        Shadows.shadowOf(Looper.getMainLooper()).idle();
    }

    private static ShadowNotificationManager notices() {
        return Shadows.shadowOf(RuntimeEnvironment.getApplication().getSystemService(NotificationManager.class));
    }
}
