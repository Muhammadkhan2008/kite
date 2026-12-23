package com.foxdebug.acode.sdcard;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import com.foxdebug.acode.MainActivity;
import com.foxdebug.acode.runtime.BaseWebActivity;
import com.foxdebug.acode.runtime.Callback;
import com.foxdebug.acode.runtime.Payload;
import com.foxdebug.acode.runtime.webview.AppWebView;
import com.foxdebug.acode.runtime.ClosedPages;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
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
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 29)
public class WorkspaceIndexTest {

  @Rule
  public final ClosedPages closedPages = new ClosedPages();

  @Rule
  public TemporaryFolder folder = new TemporaryFolder();

  private ActivityController<BaseWebActivity> controller;
  private AppWebView view;
  private WorkspaceIndex index;
  private File file;
  /** What the explorer knew about the file when it listed the folder. */
  private JSONObject listed;

  @Before
  @SuppressWarnings("unchecked")
  public void start() throws Exception {
    Class<BaseWebActivity> activity = (Class<BaseWebActivity>) (Class<?>) MainActivity.class;
    controller = Robolectric.buildActivity(activity).setup();
    view = (AppWebView) controller.get().getContentView().getChildAt(0);
    index = new WorkspaceIndex(RuntimeEnvironment.getApplication());
    file = folder.newFile("app.js");
    write("const a = 1;\n");
    listed = new JSONObject()
      .put("name", "app.js")
      .put("path", "app.js")
      .put("url", "file://" + file.getPath())
      .put("size", file.length())
      .put("modifiedDate", file.lastModified());
    // The search puts the text into the index.
    assertEquals(1, run("search", "const").size());
  }

  @After
  public void stop() {
    controller.close();
  }

  @Test
  public void aWholeWordIsFoundInAnyLanguageAndWithSigns() throws Exception {
    JSONObject word = new JSONObject().put("wholeWord", true);
    assertEquals("0 21", found("cat concat cats cat_ cat", "cat", word));
    assertEquals("0", found("\u0627\u0631\u062f\u0648 \u0627\u0631\u062f\u0648\u0632", "\u0627\u0631\u062f\u0648", word));
    assertEquals("2", found("a $price $prices", "$price", word));
    assertEquals("0", found("run() rerun()", "run()", word));
    word.put("regExp", true);
    assertEquals("0", found("one twofold bone", "one|two", word));
  }

  private static String found(String text, String search, JSONObject options) {
    java.util.regex.Matcher matcher = WorkspaceIndex.compileSearchPattern(search, options).matcher(text);
    StringBuilder at = new StringBuilder();
    while (matcher.find()) at.append(at.length() == 0 ? "" : " ").append(matcher.start());
    return at.toString();
  }

  @Test
  public void replacesInTheTextOnDiskNotInTheIndex() throws Exception {
    write("const a = 1;\nconst addedByAnAgent = 2;\n");
    List<JSONObject> events = run("replace", "const");
    assertEquals("let a = 1;\nlet addedByAnAgent = 2;\n", events.get(0).getString("text"));
  }

  @Test
  public void findsTextThatIsNewerThanTheIndex() throws Exception {
    write("const a = 1;\nconst addedByAnAgent = 2;\n");
    assertEquals(1, run("search", "addedByAnAgent").size());
  }

  @Test
  public void keepsLettersOfFilesThatAreNotUtf8() throws Exception {
    Files.write(file.toPath(), "const café = 1;\n".getBytes("windows-1252"));
    List<JSONObject> events = run("replace", "const");
    assertEquals("let café = 1;\n", events.get(0).getString("text"));
  }

  private void write(String text) throws Exception {
    Files.write(file.toPath(), text.getBytes(StandardCharsets.UTF_8));
  }

  /** The results of a job with the index turned on. */
  private List<JSONObject> run(String mode, String search) throws Exception {
    List<JSONObject> results = new ArrayList<>();
    CompletableFuture<Void> done = new CompletableFuture<>();
    Callback callback = new Callback(1, view) {
      @Override
      public synchronized void sendPayload(Payload payload) {
        try {
          JSONObject event = payload.toJSON(1, 0).getJSONObject("data");
          String type = event.optString("type", event.optString("action"));
          if (type.endsWith("-result")) results.add(event);
          if (type.startsWith("done-")) done.complete(null);
          if (type.equals("error")) done.completeExceptionally(new AssertionError(event.toString()));
        } catch (Exception error) {
          done.completeExceptionally(error);
        }
      }
    };
    index.search(
      new JSONObject()
        .put("id", mode + search)
        .put("mode", mode)
        .put("search", search)
        .put("replace", "let")
        .put("useIndex", true)
        .put("options", new JSONObject().put("caseSensitive", true))
        .put("files", new JSONArray().put(new JSONObject(listed.toString()))),
      callback
    );
    done.get(10, TimeUnit.SECONDS);
    assertTrue(results.toString(), results.size() <= 1);
    return results;
  }
}
