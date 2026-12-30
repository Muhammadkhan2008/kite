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
import java.util.HashMap;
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
 * Commands on the user's own servers, and tunnels to their ports. A login
 * takes seconds on a mobile network, so everything of a profile shares one
 * connection, which ends after a while without work.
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
  /** A tunnel begins on the phone and ends on the server, for nobody else. */
  private static final String LOOPBACK = "127.0.0.1";
  /** Android gives an app no port below this one. */
  private static final int FIRST_PORT = 1024;
  /** The SSH library lets go of a port only a moment after it was told to. */
  private static final long FREE_MS = 4000L;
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

  /**
   * Shows a port of the server on this phone, under the same number when it is
   * free, because pages name the port of their API.
   *
   * @return the port on this phone
   */
  int openTunnel(String profileID, int port) throws Exception {
    return lines.computeIfAbsent(profileID, id -> new Line()).openTunnel(profileID, port);
  }

  void closeTunnel(String profileID, int port) {
    Line line = lines.get(profileID);
    if (line != null) line.closeTunnel(port);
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

    /** Ports on this phone by the port they show. */
    private final Map<Integer, Integer> tunnels = new HashMap<>();
    private SshClient client;
    private int running;
    private long usedAt = System.currentTimeMillis();

    synchronized void began() {
      running++;
    }

    synchronized void ended() {
      running--;
      usedAt = System.currentTimeMillis();
      closeLater();
    }

    private void closeLater() {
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
      connect(profileID);
      return client.openSessionChannel(OPEN_MS, true);
    }

    synchronized int openTunnel(String profileID, int port) throws Exception {
      if (client == null || !client.isConnected()) connect(profileID);
      Integer open = tunnels.get(port);
      if (open != null) return open;
      int local = listen(port, port, 0);
      tunnels.put(port, local);
      return local;
    }

    synchronized void closeTunnel(int port) {
      Integer local = tunnels.remove(port);
      if (local == null || client == null) return;
      client.stopLocalForwarding(LOOPBACK, local);
      usedAt = System.currentTimeMillis();
      closeLater();
    }

    /** Tunnels stay at their ports, where a page may still be open. */
    private void connect(String profileID) throws Exception {
      close();
      SshClient fresh = login.connect(profileID);
      if (!fresh.isConnected()) {
        fresh.close();
        throw new IOException("Failed to establish SSH connection");
      }
      client = fresh;
      for (Map.Entry<Integer, Integer> tunnel : tunnels.entrySet()) {
        tunnel.setValue(listen(tunnel.getValue(), tunnel.getKey(), FREE_MS));
      }
    }

    private int listen(int wanted, int port, long patience) throws Exception {
      client.getForwardingPolicy().allowForwarding();
      long end = System.currentTimeMillis() + patience;
      while (wanted >= FIRST_PORT) {
        try {
          return client.startLocalForwarding(LOOPBACK, wanted, LOOPBACK, port);
        } catch (SshException inUse) {
          if (System.currentTimeMillis() >= end) break;
          Thread.sleep(100);
        }
      }
      return client.startLocalForwarding(LOOPBACK, 0, LOOPBACK, port);
    }

    synchronized void close() {
      if (client == null) return;
      try {
        // Its ports on the phone would go on listening without it.
        client.stopLocalForwarding();
        client.close();
      } catch (IOException e) {
        Log.w(TAG, "Failed to close the connection for commands", e);
      }
      client = null;
    }

    private synchronized void closeWhenIdle() {
      boolean isUsed = running > 0 || !tunnels.isEmpty();
      if (!isUsed && System.currentTimeMillis() - usedAt >= idle) close();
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
