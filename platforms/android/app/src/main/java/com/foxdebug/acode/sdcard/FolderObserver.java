package com.foxdebug.acode.sdcard;

import android.os.FileObserver;
import android.os.Handler;
import android.os.Looper;
import com.foxdebug.acode.runtime.Callback;
import com.foxdebug.acode.runtime.Payload;
import java.io.File;
import java.util.LinkedHashSet;
import java.util.Set;
import org.json.JSONArray;

/**
 * Tells the app which names in one folder were added, removed or written, no
 * matter which program did it. Bursts (npm install, git checkout) are sent as
 * one list.
 */
@SuppressWarnings("deprecation") // The File constructor needs API 29.
class FolderObserver extends FileObserver {

  private static final int MASK =
    CREATE | DELETE | MOVED_FROM | MOVED_TO | CLOSE_WRITE | DELETE_SELF | MOVE_SELF;
  private static final long QUIET_MS = 300;
  private static final int MAX_NAMES = 500;

  private final Handler handler = new Handler(Looper.getMainLooper());
  private final Set<String> names = new LinkedHashSet<>();
  private final Callback listener;
  private boolean waiting = false;

  FolderObserver(File folder, Callback listener) {
    super(folder.getAbsolutePath(), MASK);
    this.listener = listener;
  }

  @Override
  public void onEvent(int event, String name) {
    synchronized (names) {
      if (name != null && names.size() < MAX_NAMES) names.add(name);
      if (waiting) return;
      waiting = true;
    }
    handler.postDelayed(this::send, QUIET_MS);
  }

  private void send() {
    JSONArray changed;
    synchronized (names) {
      changed = new JSONArray(names);
      names.clear();
      waiting = false;
    }
    Payload payload = new Payload(Payload.Status.OK, changed);
    payload.setKeepCallback(true);
    listener.sendPayload(payload);
  }

  void stop() {
    stopWatching();
    handler.removeCallbacksAndMessages(null);
  }
}
