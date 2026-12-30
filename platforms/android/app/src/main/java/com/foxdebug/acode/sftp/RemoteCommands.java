package com.foxdebug.acode.sftp;

import android.util.Base64;
import android.util.Log;
import com.foxdebug.acode.runtime.Callback;
import com.foxdebug.acode.runtime.Payload;
import com.sshtools.client.SessionChannelNG;
import com.sshtools.client.SshClient;
import com.sshtools.common.ssh.Channel;
import com.sshtools.common.ssh.ChannelEventListener;
import com.sshtools.common.ssh.SshException;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Commands on the user's own servers. A login takes seconds on a mobile
 * network, so all commands of a profile share one connection, which ends
 * after a while without work.
 */
final class RemoteCommands {

  interface Login {
    SshClient connect(String profileID) throws Exception;
  }

  interface Watch {
    ScheduledFuture<?> on(SessionChannelNG channel);
  }

  private static final String TAG = "SFTP";
  private static final long ANSWER_MS = 30000L;
  private static final long OPEN_MS = 15000L;
  /** How long a connection without work stays. */
  long idle = 5 * 60000L;

  private final Login login;
  private final Watch watch;
  private final ScheduledExecutorService timer;
  private final Map<String, Line> lines = new ConcurrentHashMap<>();
  private final Map<String, Command> commands = new ConcurrentHashMap<>();

  RemoteCommands(Login login, Watch watch, ScheduledExecutorService timer) {
    this.login = login;
    this.watch = watch;
    this.timer = timer;
  }

  /** Blocks until the server took the command; the rest comes as events. */
  void start(String profileID, String text, Callback callback) throws Exception {
    Line line = lines.computeIfAbsent(profileID, id -> new Line());
    Command command = new Command(line, callback);
    line.began();
    try {
      command.channel = line.open(profileID);
      commands.put(command.id, command);
      command.channel.addEventListener(command);
      command.watching = watch.on(command.channel);
      if (!command.channel.executeCommand(text, "UTF-8").waitFor(ANSWER_MS).isSuccess()) {
        command.finish("The server refused to run the command");
        return;
      }
      if (command.isFinished.get()) return;
      command.send(new JSONObject().put("type", "ready").put("sessionId", command.id), true);
    } catch (Exception e) {
      if (command.channel == null) line.ended();
      else command.finish(e.getMessage() == null ? e.toString() : e.getMessage());
      if (command.channel == null) throw e;
    }
  }

  /** @return false when it has ended already */
  boolean stop(String id) {
    Command command = commands.get(id);
    if (command == null) return false;
    command.finish(null);
    return true;
  }

  /** The login changed, or is gone. */
  void forget(String profileID) {
    Line line = lines.remove(profileID);
    if (line != null) line.close();
  }

  void closeAll() {
    for (String profileID : lines.keySet()) forget(profileID);
  }

  /** The connection of one profile. */
  private final class Line {

    private SshClient client;
    private int running;
    private long usedAt = System.currentTimeMillis();

    synchronized void began() {
      running++;
    }

    synchronized void ended() {
      running--;
      usedAt = System.currentTimeMillis();
      if (timer.isShutdown()) return;
      timer.schedule(this::closeWhenIdle, idle, TimeUnit.MILLISECONDS);
    }

    synchronized SessionChannelNG open(String profileID) throws Exception {
      if (client != null && client.isConnected()) {
        try {
          return client.openSessionChannel(OPEN_MS, true);
        } catch (SshException e) {
          // The network changed since the last command.
          if (running > 1) throw e;
        }
      }
      close();
      SshClient fresh = login.connect(profileID);
      if (!fresh.isConnected()) {
        fresh.close();
        throw new IOException("Failed to establish SSH connection");
      }
      client = fresh;
      return client.openSessionChannel(OPEN_MS, true);
    }

    synchronized void close() {
      if (client == null) return;
      try {
        client.close();
      } catch (IOException e) {
        Log.w(TAG, "Failed to close the connection for commands", e);
      }
      client = null;
    }

    private synchronized void closeWhenIdle() {
      if (running == 0 && System.currentTimeMillis() - usedAt >= idle) close();
    }
  }

  private final class Command implements ChannelEventListener {

    private final String id = UUID.randomUUID().toString();
    private final AtomicBoolean isFinished = new AtomicBoolean(false);
    private final Line line;
    private final Callback callback;
    private SessionChannelNG channel;
    private ScheduledFuture<?> watching;

    private Command(Line line, Callback callback) {
      this.line = line;
      this.callback = callback;
    }

    @Override
    public void onChannelDataIn(Channel source, ByteBuffer data) {
      sendData(data);
    }

    @Override
    public void onChannelExtendedData(Channel source, ByteBuffer data, int type) {
      sendData(data);
    }

    @Override
    public void onChannelClose(Channel source) {
      finish(null);
    }

    @Override
    public void onChannelError(Channel source, Throwable error) {
      finish(error == null ? "The SSH connection failed" : error.toString());
    }

    private void sendData(ByteBuffer source) {
      if (isFinished.get() || source == null || !source.hasRemaining()) return;
      ByteBuffer data = source.asReadOnlyBuffer();
      byte[] bytes = new byte[data.remaining()];
      data.get(bytes);
      try {
        send(
          new JSONObject()
            .put("type", "data")
            .put("data", Base64.encodeToString(bytes, Base64.NO_WRAP)),
          true
        );
      } catch (JSONException e) {
        finish(e.getMessage());
      }
    }

    private void finish(String error) {
      if (!isFinished.compareAndSet(false, true)) return;
      commands.remove(id, this);
      if (watching != null) watching.cancel(false);
      try {
        channel.close();
      } catch (Exception e) {
        Log.w(TAG, "Failed to close the channel of a command", e);
      }
      line.ended();
      try {
        JSONObject event = new JSONObject().put("type", error == null ? "exit" : "error");
        int code = channel.getExitCode();
        if (error != null) event.put("message", error);
        else if (code != SessionChannelNG.EXITCODE_NOT_RECEIVED) event.put("exitCode", code);
        send(event, false);
      } catch (JSONException e) {
        callback.error(e.getMessage());
      }
    }

    private void send(JSONObject event, boolean hasMore) {
      Payload payload = new Payload(Payload.Status.OK, event);
      payload.setKeepCallback(hasMore);
      callback.sendPayload(payload);
    }
  }
}
