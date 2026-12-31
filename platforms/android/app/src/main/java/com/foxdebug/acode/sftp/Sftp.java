package com.foxdebug.acode.sftp;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.net.Uri;
import android.util.Base64;
import android.util.Log;
import com.sshtools.client.SshClient;
import com.sshtools.client.SshClient.SshClientBuilder;
import com.sshtools.client.SshClientContext;
import com.sshtools.client.SessionChannelNG;
import com.sshtools.client.sftp.SftpClient;
import com.sshtools.client.sftp.SftpClient.SftpClientBuilder;
import com.sshtools.common.knownhosts.HostKeyVerification;
import com.sshtools.common.permissions.PermissionDeniedException;
import com.sshtools.common.policy.FileSystemPolicy;
import com.sshtools.common.publickey.InvalidPassphraseException;
import com.sshtools.common.publickey.SshKeyUtils;
import com.sshtools.common.ssh.SshException;
import com.sshtools.common.ssh.SshIOException;
import com.sshtools.common.ssh.Channel;
import com.sshtools.common.ssh.ChannelEventListener;
import com.sshtools.common.ssh.RequestFuture;
import com.sshtools.common.ssh.components.SshKeyPair;
import com.sshtools.common.ssh.components.SshPublicKey;
import com.sshtools.common.ssh.components.jce.JCEProvider;
import com.sshtools.common.util.UnsignedInteger32;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.InterruptedIOException;
import java.io.OutputStream;
import java.io.UnsupportedEncodingException;
import java.lang.SecurityException;
import java.lang.reflect.Method;
import java.net.URI;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.Security;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.FutureTask;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import com.foxdebug.acode.runtime.BridgeContext;
import com.foxdebug.acode.runtime.Callback;
import com.foxdebug.acode.runtime.Service;
import com.foxdebug.acode.security.TrustDialog;
import com.foxdebug.acode.runtime.Payload;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.bouncycastle.jce.provider.BouncyCastleProvider;

public class Sftp extends Service {

  private static final String TAG = "SFTP";
  // Maverick's 16 MB default is allocated in full for every SFTP subsystem.
  // A smaller mobile window prevents connection bursts from exhausting the heap.
  private static final long SFTP_MAX_WINDOW_SIZE = 1024L * 1024L;
  private static final long SFTP_MIN_WINDOW_SIZE = 128L * 1024L;
  private static final long DEFAULT_CONNECT_TIMEOUT_MS = 10000L;
  private static final long MIN_CONNECT_TIMEOUT_MS = 1000L;
  private static final long MAX_CONNECT_TIMEOUT_MS = 30000L;
  private static boolean cryptoProviderConfigured;
  /** How long a server may say nothing while Kite waits, in milliseconds. */
  long maxSilence = 30000L;
  private final ScheduledExecutorService watcher =
    Executors.newSingleThreadScheduledExecutor();
  private final Object connectionLock = new Object();
  private final Map<String, ConnectionAttempt> connectionAttempts =
    new ConcurrentHashMap<>();
  private final Map<String, RemoteShell> remoteShells = new ConcurrentHashMap<>();
  final RemoteCommands commands = new RemoteCommands(
    this::connectForCommands,
    this::endWhenSilent,
    watcher
  );
  private SshClient ssh;
  private SftpClient sftp;
  private Context context;
  private Activity activity;
  private String connectionID;
  private SftpSecurityStore securityStore;

  private final class ConnectionAttempt {

    private final Callback callback;
    private final AtomicBoolean cancelled = new AtomicBoolean(false);
    private final AtomicBoolean completed = new AtomicBoolean(false);
    private volatile Future<?> future;

    private ConnectionAttempt(Callback callback) {
      this.callback = callback;
    }

    private void setFuture(Future<?> future) {
      this.future = future;
      if (cancelled.get()) future.cancel(true);
    }

    private boolean isCancelled() {
      return cancelled.get();
    }

    private void cancel() {
      cancelled.set(true);
      Future<?> current = future;
      if (current != null) current.cancel(true);
      error(connectionCancelledError());
    }

    private void success() {
      if (completed.compareAndSet(false, true)) callback.success();
    }

    private void success(String value) {
      if (completed.compareAndSet(false, true)) callback.success(value);
    }

    private void error(String message) {
      if (completed.compareAndSet(false, true)) callback.error(message);
    }

    private void error(JSONObject error) {
      if (completed.compareAndSet(false, true)) callback.error(error);
    }
  }

  private final class ConnectionSecurity {

    private final String hostname;
    private final int port;
    private volatile JSONObject failure;
    private volatile boolean askedUser;
    /** Open while the user compares a fingerprint. */
    private volatile CountDownLatch question = new CountDownLatch(0);

    private ConnectionSecurity(String hostname, int port) {
      this.hostname = hostname;
      this.port = port;
    }

    private void configure(SshClientContext sshContext) {
      configureClient(sshContext);
      sshContext.setHostKeyVerification(
        new HostKeyVerification() {
          @Override
          public boolean verifyHost(String host, SshPublicKey publicKey)
            throws SshException {
            try {
              String fingerprint = publicKey.getFingerprint();
              String algorithm = publicKey.getAlgorithm();
              String encodedKey = Base64.encodeToString(
                publicKey.getEncoded(),
                Base64.NO_WRAP
              );
              String endpoint = hostname + ":" + port;
              JSONObject trusted = securityStore.getKnownHost(endpoint);
              String expected = trusted == null
                ? null
                : trusted.optString("fingerprint");
              String expectedKey = trusted == null
                ? ""
                : trusted.optString("publicKey");
              boolean isKnown = expectedKey.isEmpty()
                ? fingerprint.equals(expected)
                : encodedKey.equals(expectedKey);
              if (isKnown) return true;
              question = new CountDownLatch(1);
              if (
                TrustDialog.ask(
                  activity,
                  trusted == null ? "Unknown SSH host" : "SSH host key changed",
                  hostKeyQuestion(endpoint, algorithm, expected, fingerprint)
                )
              ) {
                securityStore.trustHost(
                  endpoint,
                  algorithm,
                  fingerprint,
                  encodedKey
                );
                askedUser = true;
                return true;
              }
              failure = hostKeyFailure(
                trusted == null ? "HOST_KEY_REJECTED" : "HOST_KEY_CHANGED",
                endpoint,
                fingerprint,
                expected
              );
              return false;
            } catch (JSONException | InterruptedException e) {
              if (e instanceof InterruptedException) {
                Thread.currentThread().interrupt();
              }
              throw new SshException(
                "Could not verify the SSH host key",
                SshException.HOST_KEY_ERROR,
                e
              );
            } finally {
              question.countDown();
            }
          }
        }
      );
    }

    /**
     * Logs in. While the user compares the fingerprint the server may give up
     * on the connection, and so does the time limit: once more after a yes.
     */
    private SshClient connect(SshClientBuilder builder)
      throws IOException, SshException {
      try {
        SshClient client = builder.onConfigure(this::configure).build();
        if (!askedUser || client.isConnected()) return client;
      } catch (IOException | SshException e) {
        waitForAnswer();
        if (!askedUser) throw e;
      }
      askedUser = false;
      return builder.onConfigure(this::configure).build();
    }

    private void waitForAnswer() throws IOException {
      try {
        question.await();
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
        throw new InterruptedIOException("The connection was cancelled");
      }
    }

    private boolean report(Callback callback) {
      JSONObject error = takeFailure();
      if (error == null) return false;
      callback.error(error);
      return true;
    }

    private JSONObject takeFailure() {
      JSONObject error = failure;
      failure = null;
      return error;
    }
  }

  private final class RemoteShell {

    private final String id;
    private final SshClient client;
    private final SessionChannelNG channel;
    private final Callback streamCallback;
    private final AtomicBoolean finished = new AtomicBoolean(false);
    private final ExecutorService inputWriter = Executors.newSingleThreadExecutor();

    private RemoteShell(
      String id,
      SshClient client,
      SessionChannelNG channel,
      Callback streamCallback
    ) {
      this.id = id;
      this.client = client;
      this.channel = channel;
      this.streamCallback = streamCallback;
    }

    private void sendData(ByteBuffer source) {
      if (finished.get() || source == null || !source.hasRemaining()) return;

      ByteBuffer data = source.asReadOnlyBuffer();
      byte[] bytes = new byte[data.remaining()];
      data.get(bytes);
      try {
        JSONObject event = new JSONObject();
        event.put("type", "data");
        event.put("data", Base64.encodeToString(bytes, Base64.NO_WRAP));
        sendShellEvent(streamCallback, event, true);
      } catch (JSONException e) {
        finish(null, e.getMessage());
      }
    }

    private void finish(Integer exitCode, String error) {
      if (!finished.compareAndSet(false, true)) return;
      remoteShells.remove(id, this);
      inputWriter.shutdownNow();

      try {
        channel.close();
      } catch (Exception e) {
        Log.w(TAG, "Failed to close SSH shell channel " + id, e);
      }
      try {
        client.close();
      } catch (IOException e) {
        Log.w(TAG, "Failed to close SSH shell connection " + id, e);
      }

      try {
        JSONObject event = new JSONObject();
        event.put("type", error == null ? "exit" : "error");
        if (exitCode != null) event.put("exitCode", exitCode);
        if (error != null) event.put("message", error);
        sendShellEvent(streamCallback, event, false);
      } catch (JSONException e) {
        streamCallback.error(errMessage(e));
      }
    }

    private void write(String input, Callback callback) {
      if (finished.get()) {
        callback.error("SSH shell is not connected");
        return;
      }

      try {
        inputWriter.execute(
          new Runnable() {
            @Override
            public void run() {
              try {
                byte[] data = input.getBytes(StandardCharsets.UTF_8);
                channel.getOutputStream().write(data);
                channel.getOutputStream().flush();
                callback.success();
              } catch (IOException e) {
                finish(null, errMessage(e));
                callback.error(errMessage(e));
              }
            }
          }
        );
      } catch (RejectedExecutionException e) {
        callback.error("SSH shell is not connected");
      }
    }
  }

  public void initialize(BridgeContext bridgeContext) {
    super.initialize(bridgeContext);
    context = host.getContext();
    activity = host.getActivity();
    securityStore = openStore();
    System.setProperty("maverick.log.nothread", "true");
    configureCryptoProvider();
  }

  SftpSecurityStore openStore() {
    return new SftpSecurityStore(context);
  }

  private static synchronized void configureCryptoProvider() {
    if (cryptoProviderConfigured) return;

    Security.removeProvider(BouncyCastleProvider.PROVIDER_NAME);
    Security.insertProviderAt(new BouncyCastleProvider(), 1);
    JCEProvider.enableBouncyCastle(true);
    cryptoProviderConfigured = true;
  }

  private static void configureClient(SshClientContext sshContext) {
    FileSystemPolicy policy = sshContext.getPolicy(FileSystemPolicy.class);
    policy.setSftpMaxWindowSize(
      new UnsignedInteger32(SFTP_MAX_WINDOW_SIZE)
    );
    policy.setSftpMinWindowSize(
      new UnsignedInteger32(SFTP_MIN_WINDOW_SIZE)
    );
    policy.setMaximumNumberofAsyncSFTPRequests(4);
  }

  private void closeConnectionQuietly() {
    SftpClient previousSftp = sftp;
    SshClient previousSsh = ssh;
    sftp = null;
    ssh = null;
    connectionID = null;

    if (previousSftp != null) {
      try {
        previousSftp.quit();
      } catch (Exception e) {
        Log.w(TAG, "Failed to close the SFTP subsystem", e);
      }
    }
    if (previousSsh != null) {
      try {
        previousSsh.close();
      } catch (Exception e) {
        Log.w(TAG, "Failed to close the SSH connection", e);
      }
    }
  }

  private boolean establishConnection(
    SshClientBuilder builder,
    String newConnectionID,
    ConnectionSecurity security,
    ConnectionAttempt attempt
  ) throws IOException, SshException, PermissionDeniedException {
    synchronized (connectionLock) {
      closeConnectionQuietly();
      ssh = security.connect(builder);
      if (attempt.isCancelled()) {
        closeConnectionQuietly();
        return false;
      }
      if (!ssh.isConnected()) {
        closeConnectionQuietly();
        return false;
      }

      connectionID = newConnectionID;
      try {
        sftp = SftpClientBuilder.create().withClient(ssh).build();
      } catch (IOException | SshException | PermissionDeniedException e) {
        closeConnectionQuietly();
        throw e;
      }

      if (attempt.isCancelled()) {
        closeConnectionQuietly();
        return false;
      }

      try {
        sftp.getSubsystemChannel().setCharsetEncoding("UTF-8");
      } catch (UnsupportedEncodingException | SshException e) {
        Log.w(TAG, "Failed to set UTF-8 encoding, using the default", e);
      }
      return true;
    }
  }

  private static void sendShellEvent(
    Callback callback,
    JSONObject event,
    boolean keepCallback
  ) {
    Payload result = new Payload(Payload.Status.OK, event);
    result.setKeepCallback(keepCallback);
    callback.sendPayload(result);
  }

  private static JSONObject hostKeyFailure(
    String code,
    String host,
    String fingerprint,
    String expectedFingerprint
  ) throws JSONException {
    JSONObject error = new JSONObject();
    error.put("code", code);
    error.put("host", host);
    error.put("fingerprint", fingerprint);
    if (expectedFingerprint != null) {
      error.put("expectedFingerprint", expectedFingerprint);
    }
    return error;
  }

  private static JSONObject connectionCancelledError() {
    JSONObject error = new JSONObject();
    try {
      error.put("code", "SFTP_CONNECT_CANCELLED");
      error.put("message", "SFTP connection cancelled");
      error.put("cancelled", true);
      error.put("nonRetryable", true);
    } catch (JSONException ignored) {}
    return error;
  }

  private static String hostKeyQuestion(
    String endpoint,
    String algorithm,
    String expected,
    String fingerprint
  ) {
    String why = expected == null
      ? "This is the first connection to " + endpoint + "."
      : "The identity of " +
      endpoint +
      " has changed. The server may be set up again, or somebody is " +
      "listening in between.\n\nBefore: " +
      expected;
    return (
      why +
      "\n\nKey type: " +
      algorithm +
      "\nFingerprint: " +
      fingerprint +
      "\n\nVerify this fingerprint before trusting the host."
    );
  }

  private void closeRemoteShells() {
    for (RemoteShell shell : remoteShells.values()) {
      shell.finish(null, null);
    }
    remoteShells.clear();
  }

  private void cancelConnectionAttempts() {
    for (ConnectionAttempt attempt : connectionAttempts.values()) {
      attempt.cancel();
    }
    connectionAttempts.clear();
  }

  @Override
  public void onReset() {
    cancelConnectionAttempts();
    closeRemoteShells();
    commands.closeAll();
    super.onReset();
  }

  @Override
  public void onDestroy() {
    cancelConnectionAttempts();
    closeRemoteShells();
    commands.closeAll();
    watcher.shutdownNow();
    super.onDestroy();
  }

  private SshClientBuilder buildProfileBuilder(JSONObject profile)
    throws IOException, InvalidPassphraseException, JSONException {
    return buildProfileBuilder(profile, DEFAULT_CONNECT_TIMEOUT_MS);
  }

  private SshClientBuilder buildProfileBuilder(
    JSONObject profile,
    long connectTimeout
  ) throws IOException, InvalidPassphraseException, JSONException {
    SshClientBuilder builder = SshClientBuilder.create()
      .withHostname(profile.getString("hostname"))
      .withPort(profile.optInt("port", 22))
      .withConnectTimeout(connectTimeout)
      .withUsername(profile.getString("username"));

    if ("key".equals(profile.optString("authType"))) {
      byte[] privateKey = Base64.decode(
        profile.getString("privateKey"),
        Base64.NO_WRAP
      );
      SshKeyPair keyPair = SshKeyUtils.getPrivateKey(
        new ByteArrayInputStream(privateKey),
        profile.optString("passphrase")
      );
      builder.withIdentities(keyPair);
    } else {
      builder.withPassword(profile.optString("password"));
    }
    return builder;
  }

  private byte[] readUri(String uriString) throws IOException {
    if (uriString == null || uriString.isEmpty()) {
      throw new IOException("Private key file is required");
    }
    try (
      InputStream input = context
        .getContentResolver()
        .openInputStream(Uri.parse(uriString));
      ByteArrayOutputStream output = new ByteArrayOutputStream()
    ) {
      if (input == null) throw new IOException("Could not open key file");
      byte[] buffer = new byte[8192];
      int read;
      while ((read = input.read(buffer)) != -1) {
        output.write(buffer, 0, read);
      }
      return output.toByteArray();
    }
  }

  private void openRemoteShell(
    SshClient shellClient,
    int columns,
    int rows,
    Callback callback
  ) throws SshException, JSONException, IOException {
    if (!shellClient.isConnected()) {
      shellClient.close();
      throw new IOException("Failed to establish SSH connection");
    }

    String shellID = UUID.randomUUID().toString();
    SessionChannelNG channel;
    try {
      channel = shellClient.openSessionChannel(true);
    } catch (SshException e) {
      shellClient.close();
      throw e;
    }
    RemoteShell shell = new RemoteShell(shellID, shellClient, channel, callback);
    remoteShells.put(shellID, shell);

    channel.addEventListener(
      new ChannelEventListener() {
        @Override
        public void onChannelDataIn(Channel source, ByteBuffer data) {
          shell.sendData(data);
        }

        @Override
        public void onChannelExtendedData(
          Channel source,
          ByteBuffer data,
          int type
        ) {
          shell.sendData(data);
        }

        @Override
        public void onChannelClose(Channel source) {
          int exitCode = channel.getExitCode();
          shell.finish(
            exitCode == SessionChannelNG.EXITCODE_NOT_RECEIVED ? null : exitCode,
            null
          );
        }

        @Override
        public void onChannelError(Channel source, Throwable error) {
          shell.finish(null, error == null ? "SSH shell error" : error.toString());
        }
      }
    );

    RequestFuture pty = channel
      .allocatePseudoTerminal("xterm-256color", columns, rows)
      .waitFor(30000L);
    if (!pty.isSuccess()) {
      shell.finish(null, "Remote server rejected PTY allocation");
      return;
    }
    if (shell.finished.get()) return;

    RequestFuture start = channel.startShell().waitFor(30000L);
    if (!start.isSuccess()) {
      shell.finish(null, "Remote server rejected the interactive shell");
      return;
    }
    if (shell.finished.get()) return;

    JSONObject ready = new JSONObject();
    ready.put("type", "ready");
    ready.put("sessionId", shellID);
    sendShellEvent(callback, ready, true);
  }

  public void openShellUsingProfile(JSONArray args, Callback callback) {
    host
      .getThreadPool()
      .execute(
        new Runnable() {
          public void run() {
            ConnectionSecurity security = null;
            try {
              String profileID = args.optString(0);
              int columns = Math.max(1, args.optInt(1, 80));
              int rows = Math.max(1, args.optInt(2, 24));
              JSONObject profile = securityStore.getProfile(profileID);
              ConnectionSecurity profileSecurity = new ConnectionSecurity(
                profile.getString("hostname"),
                profile.optInt("port", 22)
              );
              security = profileSecurity;
              openRemoteShell(
                buildProfileBuilder(profile)
                  .onConfigure(profileSecurity::configure)
                  .build(),
                columns,
                rows,
                callback
              );
            } catch (InvalidPassphraseException e) {
              callback.error("Invalid passphrase for stored key");
            } catch (Exception e) {
              if (security != null && security.report(callback)) return;
              callback.error("Failed to open SSH shell: " + errMessage(e));
              Log.e(TAG, "Failed to open SSH shell from profile", e);
            }
          }
        }
      );
  }

  /** Login problems the page can act on, such as a host the user refused. */
  private static final class LoginRefused extends IOException {

    private final JSONObject reason;

    private LoginRefused(JSONObject reason) {
      super(reason.optString("code"));
      this.reason = reason;
    }
  }

  private SshClient connectForCommands(String profileID) throws Exception {
    JSONObject profile = securityStore.getProfile(profileID);
    ConnectionSecurity security = new ConnectionSecurity(
      profile.getString("hostname"),
      profile.optInt("port", 22)
    );
    try {
      return security.connect(buildProfileBuilder(profile));
    } catch (Exception e) {
      JSONObject reason = security.takeFailure();
      if (reason != null) throw new LoginRefused(reason);
      throw e;
    }
  }

  public void runUsingProfile(JSONArray args, Callback callback) {
    host.getThreadPool().execute(() -> {
      try {
        commands.start(args.optString(0), args.optString(1), callback);
      } catch (LoginRefused e) {
        callback.error(e.reason);
      } catch (InvalidPassphraseException e) {
        callback.error("Invalid passphrase for stored key");
      } catch (Exception e) {
        callback.error("Could not connect: " + errMessage(e));
      }
    });
  }

  public void stopRun(JSONArray args, Callback callback) {
    host.getThreadPool().execute(() -> {
      commands.stop(args.optString(0));
      callback.success();
    });
  }

  public void openTunnel(JSONArray args, Callback callback) {
    host.getThreadPool().execute(() -> {
      try {
        callback.success(commands.openTunnel(args.optString(0), args.optInt(1)));
      } catch (LoginRefused e) {
        callback.error(e.reason);
      } catch (Exception e) {
        callback.error("Could not connect: " + errMessage(e));
      }
    });
  }

  public void closeTunnel(JSONArray args, Callback callback) {
    host.getThreadPool().execute(() -> {
      commands.closeTunnel(args.optString(0), args.optInt(1));
      callback.success();
    });
  }

  public void saveProfile(JSONArray args, Callback callback) {
    host
      .getThreadPool()
      .execute(
        new Runnable() {
          public void run() {
            try {
              String requestedID = args.optString(0, null);
              if (requestedID != null && !requestedID.isEmpty()) {
                callback.error("Legacy profile import cannot replace a saved profile");
                return;
              }
              String authType = args.optString(4, "password");
              JSONObject profile = new JSONObject();
              profile.put("hostname", args.getString(1));
              profile.put("port", args.optInt(2, 22));
              profile.put("username", args.getString(3));
              profile.put("authType", authType);
              if ("key".equals(authType)) {
                profile.put(
                  "privateKey",
                  Base64.encodeToString(readUri(args.optString(6)), Base64.NO_WRAP)
                );
                profile.put("passphrase", args.optString(7));
              } else {
                profile.put("password", args.optString(5));
              }
              String profileID = securityStore.saveProfile(requestedID, profile);
              commands.forget(profileID);
              callback.success(profileID);
            } catch (Exception e) {
              callback.error("Could not securely save SFTP profile: " + errMessage(e));
              Log.e(TAG, "Could not save SFTP profile", e);
            }
          }
        }
      );
  }

  public void editProfile(JSONArray args, Callback callback) {
    host
      .getThreadPool()
      .execute(
        new Runnable() {
          public void run() {
            try {
              String requestedID = nullableProfileID(args);
              JSONObject existing = requestedID == null
                ? null
                : securityStore.getProfile(requestedID);
              String hostname = args.getString(1).trim();
              int port = args.optInt(2, 22);
              String username = args.getString(3).trim();
              String authType = args.optString(4, "password");
              if (hostname.isEmpty()) {
                throw new IllegalArgumentException("Hostname is required");
              }
              if (username.isEmpty()) {
                throw new IllegalArgumentException("Username is required");
              }
              if (port < 1 || port > 65535) {
                throw new IllegalArgumentException(
                  "Port must be between 1 and 65535"
                );
              }

              JSONObject profile = new JSONObject();
              profile.put("hostname", hostname);
              profile.put("port", port);
              profile.put("username", username);
              profile.put("authType", authType);
              if ("key".equals(authType)) {
                String keyFile = args.optString(6);
                if (!keyFile.isEmpty()) {
                  profile.put(
                    "privateKey",
                    Base64.encodeToString(readUri(keyFile), Base64.NO_WRAP)
                  );
                  profile.put("passphrase", args.optString(7));
                } else if (
                  existing != null &&
                  "key".equals(existing.optString("authType"))
                ) {
                  profile.put("privateKey", existing.getString("privateKey"));
                  profile.put("passphrase", existing.optString("passphrase"));
                } else {
                  throw new IllegalArgumentException(
                    "Select a private key file"
                  );
                }
              } else {
                String password = args.optString(5);
                if (
                  password.isEmpty() &&
                  existing != null &&
                  "password".equals(existing.optString("authType"))
                ) {
                  password = existing.optString("password");
                }
                profile.put("password", password);
              }

              String profileID = securityStore.saveProfile(
                requestedID,
                profile
              );
              commands.forget(profileID);
              callback.success(profileInfo(profileID, profile));
            } catch (Exception e) {
              callback.error(
                "Could not securely save SFTP profile: " + errMessage(e)
              );
              Log.e(TAG, "Could not save SFTP profile", e);
            }
          }
        }
      );
  }

  public void getProfileInfo(JSONArray args, Callback callback) {
    host
      .getThreadPool()
      .execute(
        new Runnable() {
          public void run() {
            try {
              String profileID = args.getString(0);
              callback.success(
                profileInfo(profileID, securityStore.getProfile(profileID))
              );
            } catch (Exception e) {
              callback.error("Could not read SFTP profile: " + errMessage(e));
            }
          }
        }
      );
  }

  private static JSONObject profileInfo(String profileID, JSONObject profile)
    throws JSONException {
    JSONObject info = new JSONObject();
    info.put("profileId", profileID);
    info.put("hostname", profile.getString("hostname"));
    info.put("port", profile.optInt("port", 22));
    info.put("username", profile.getString("username"));
    info.put("authType", profile.optString("authType", "password"));
    return info;
  }

  private static String nullableProfileID(JSONArray args) {
    if (args.length() == 0 || args.isNull(0)) return null;
    String value = args.optString(0, null);
    if (value == null) return null;
    value = value.trim();
    if (
      value.isEmpty() ||
      "null".equalsIgnoreCase(value) ||
      "undefined".equalsIgnoreCase(value)
    ) return null;
    return value;
  }

  public void deleteProfile(JSONArray args, Callback callback) {
    String profileID = args.optString(0);
    try {
      JSONObject profile = securityStore.getProfile(profileID);
      String label = profile.optString("username") + "@" + profile.optString("hostname");
      activity.runOnUiThread(
        () -> {
          AlertDialog confirmation = new AlertDialog.Builder(activity)
            .setTitle("Delete saved SSH credentials?")
            .setMessage(
              "Remove the encrypted SFTP/SSH profile for " + label + "?"
            )
            .setNegativeButton(
              "Cancel",
              (ignored, which) -> callback.error("Profile deletion was cancelled")
            )
            .setPositiveButton(
              "Delete",
              (ignored, which) -> {
                securityStore.deleteProfile(profileID);
                commands.forget(profileID);
                callback.success();
              }
            )
            .create();
          confirmation.setOnCancelListener(
            ignored -> callback.error("Profile deletion was cancelled")
          );
          confirmation.show();
        }
      );
    } catch (Exception e) {
      callback.error("Could not delete SFTP profile: " + errMessage(e));
    }
  }

  public void writeShell(JSONArray args, Callback callback) {
    RemoteShell shell = remoteShells.get(args.optString(0));
    if (shell == null || shell.finished.get()) {
      callback.error("SSH shell is not connected");
      return;
    }
    shell.write(args.optString(1), callback);
  }

  public void resizeShell(JSONArray args, Callback callback) {
    String shellID = args.optString(0);
    RemoteShell shell = remoteShells.get(shellID);
    if (shell == null || shell.finished.get()) {
      callback.error("SSH shell is not connected");
      return;
    }
    shell.channel.changeTerminalDimensions(
      Math.max(1, args.optInt(1, 80)),
      Math.max(1, args.optInt(2, 24)),
      0,
      0
    );
    callback.success();
  }

  public void closeShell(JSONArray args, Callback callback) {
    RemoteShell shell = remoteShells.get(args.optString(0));
    if (shell != null) shell.finish(null, null);
    callback.success();
  }

  public boolean execute(
    String action,
    JSONArray args,
    Callback callback
  ) {
    if (!isAllowedAction(action)) {
      callback.error("SFTP action is not available: " + action);
      return false;
    }
    try {
      Method method = Sftp.class
        .getDeclaredMethod(action, JSONArray.class, Callback.class);

      if (method != null) {
        method.invoke(this, args, callback);
        return true;
      }
    } catch (NoSuchMethodException e) {
      callback.error("Method not found: " + action);
      return false;
    } catch (SecurityException e) {
      callback.error("Security exception: " + e.getMessage());
      return false;
    } catch (Exception e) {
      callback.error("Exception: " + e.getMessage());
      return false;
    }

    return false;
  }

  private static boolean isAllowedAction(String action) {
    switch (action) {
      case "exec":
      case "connectUsingProfile":
      case "testProfile":
      case "cancelConnection":
      case "saveProfile":
      case "editProfile":
      case "getProfileInfo":
      case "deleteProfile":
      case "getFile":
      case "putFile":
      case "lsDir":
      case "stat":
      case "mkdir":
      case "rm":
      case "createFile":
      case "rename":
      case "pwd":
      case "close":
      case "isConnected":
      case "openShellUsingProfile":
      case "writeShell":
      case "resizeShell":
      case "closeShell":
      case "runUsingProfile":
      case "stopRun":
      case "openTunnel":
      case "closeTunnel":
        return true;
      default:
        return false;
    }
  }

  public void connectUsingProfile(JSONArray args, Callback callback) {
    startProfileConnection(args, callback, false);
  }

  public void testProfile(JSONArray args, Callback callback) {
    startProfileConnection(args, callback, true);
  }

  public void cancelConnection(JSONArray args, Callback callback) {
    ConnectionAttempt attempt = connectionAttempts.get(args.optString(0));
    if (attempt != null) attempt.cancel();
    callback.success();
  }

  private void startProfileConnection(
    JSONArray args,
    Callback callback,
    boolean returnWorkingDirectory
  ) {
    String suppliedRequestID = args.optString(1);
    String requestID = suppliedRequestID.isEmpty()
      ? UUID.randomUUID().toString()
      : suppliedRequestID;
    long requestedTimeout = args.optLong(2, DEFAULT_CONNECT_TIMEOUT_MS);
    long connectTimeout = Math.max(
      MIN_CONNECT_TIMEOUT_MS,
      Math.min(requestedTimeout, MAX_CONNECT_TIMEOUT_MS)
    );
    ConnectionAttempt attempt = new ConnectionAttempt(callback);
    if (connectionAttempts.putIfAbsent(requestID, attempt) != null) {
      callback.error("An SFTP connection with this request ID is already running");
      return;
    }

    FutureTask<Void> task = new FutureTask<Void>(
      () -> {
        ConnectionSecurity security = null;
        String profileID = args.optString(0);
        try {
          JSONObject profile = securityStore.getProfile(profileID);
          ConnectionSecurity profileSecurity = new ConnectionSecurity(
            profile.getString("hostname"),
            profile.optInt("port", 22)
          );
          security = profileSecurity;
          SshClientBuilder builder = buildProfileBuilder(
            profile,
            connectTimeout
          );
          boolean connected;
          String workingDirectory = null;
          if (returnWorkingDirectory) {
            synchronized (connectionLock) {
              connected = establishConnection(
                builder,
                profileID,
                profileSecurity,
                attempt
              );
              if (connected && !attempt.isCancelled()) {
                SftpClient activeSftp = sftp;
                if (activeSftp == null) {
                  throw new IOException(
                    "SFTP connection was closed before validation"
                  );
                }
                workingDirectory = activeSftp.pwd();
              }
            }
          } else {
            connected = establishConnection(
              builder,
              profileID,
              profileSecurity,
              attempt
            );
          }
          if (connected) {
            if (attempt.isCancelled()) return null;
            if (returnWorkingDirectory) {
              attempt.success(workingDirectory);
            } else {
              attempt.success();
            }
            return null;
          }
          if (attempt.isCancelled()) return null;
          JSONObject securityError = security.takeFailure();
          if (securityError != null) {
            attempt.error(securityError);
            return null;
          }
          attempt.error("Failed to establish SSH connection");
        } catch (InvalidPassphraseException e) {
          if (!attempt.isCancelled()) {
            attempt.error("Invalid passphrase for stored key");
          }
        } catch (Exception e) {
          if (attempt.isCancelled()) return null;
          JSONObject securityError = security == null
            ? null
            : security.takeFailure();
          if (securityError != null) {
            attempt.error(securityError);
            return null;
          }
          attempt.error(errMessage(e));
          Log.e(TAG, "Failed to connect SFTP profile", e);
        } catch (OutOfMemoryError e) {
          synchronized (connectionLock) {
            closeConnectionQuietly();
          }
          if (!attempt.isCancelled()) {
            attempt.error("Not enough memory to initialize SFTP");
          }
        }
        return null;
      }
    ) {
      @Override
      protected void done() {
        connectionAttempts.remove(requestID, attempt);
      }
    };

    attempt.setFuture(task);
    host.getThreadPool().execute(task);
  }

  public void exec(JSONArray args, Callback callback) {
    host
      .getThreadPool()
      .execute(
        new Runnable() {
          public void run() {
            try {
              String command = args.optString(0);
              if (ssh != null) {
                JSONObject res = new JSONObject();
                StringBuffer buffer = new StringBuffer();
                int code = ssh.executeCommandWithResult(command, buffer);
                String result = buffer.toString();
                res.put("code", code);
                res.put("result", result);
                callback.success(res);
                return;
              }
              callback.error("Not connected");
            } catch (IOException | JSONException | RuntimeException e) {
              callback.error(errMessage(e));
            }
          }
        }
      );
  }

  public void getFile(JSONArray args, Callback callback) {
    run(callback, client -> {
      Uri copy = Uri.parse(args.optString(1));
      try (
        InputStream from = client.getInputStream(args.optString(0));
        OutputStream to = context.getContentResolver().openOutputStream(copy, "wt")
      ) {
        byte[] buffer = new byte[32768];
        int count;
        while ((count = from.read(buffer)) != -1) to.write(buffer, 0, count);
      }
      return "OK";
    });
  }

  public void putFile(JSONArray args, Callback callback) {
    run(callback, client -> {
      File copy = new File(URI.create(args.optString(1)));
      client.put(copy.getAbsolutePath(), args.optString(0));
      return "OK";
    });
  }

  public void lsDir(JSONArray args, Callback callback) {
    run(callback, client -> SftpFiles.list(client, args.optString(0)));
  }

  public void stat(JSONArray args, Callback callback) {
    run(callback, client -> SftpFiles.stat(client, args.optString(0)));
  }

  public void mkdir(JSONArray args, Callback callback) {
    run(callback, client -> {
      client.mkdir(args.optString(0));
      return "OK";
    });
  }

  public void rm(JSONArray args, Callback callback) {
    run(callback, client -> {
      SftpFiles.delete(client, args.optString(0), args.optBoolean(2, false));
      return "OK";
    });
  }

  public void createFile(JSONArray args, Callback callback) {
    run(callback, client -> {
      SftpFiles.create(client, args.optString(0), args.optString(1));
      return "OK";
    });
  }

  public void rename(JSONArray args, Callback callback) {
    run(callback, client -> {
      SftpFiles.rename(client, args.optString(0), args.optString(1));
      return "OK";
    });
  }

  public void pwd(JSONArray args, Callback callback) {
    run(callback, SftpClient::pwd);
  }

  private interface Work {
    Object on(SftpClient client) throws Exception;
  }

  /**
   * The network can go away without a word, for example when the phone leaves
   * the Wi-Fi. Then nothing would ever end.
   */
  private ScheduledFuture<?> endWhenSilent(SessionChannelNG channel) {
    long began = System.currentTimeMillis();
    return watcher.scheduleWithFixedDelay(
      () -> {
        long heard = Math.max(began, channel.getLastActivity());
        if (System.currentTimeMillis() - heard < maxSilence) return;
        channel.getConnectionProtocol().getTransport().kill();
      },
      maxSilence / 10,
      maxSilence / 10,
      TimeUnit.MILLISECONDS
    );
  }

  /** One after the other: a new connection would cut what is still running. */
  private void run(Callback callback, Work work) {
    host.getThreadPool().execute(() -> {
      synchronized (connectionLock) {
        SftpClient client = sftp;
        if (ssh == null || !ssh.isConnected() || client == null || client.isClosed()) {
          callback.error("Not connected");
          return;
        }
        ScheduledFuture<?> watch = endWhenSilent(client.getSubsystemChannel().getSession());
        try {
          answer(callback, work.on(client));
        } catch (Exception e) {
          if (isLost(e)) {
            invalidateSftpConnection(client, e);
            callback.error("SFTP connection was interrupted. Reconnect and try again.");
          } else {
            callback.error(errMessage(e));
          }
        } finally {
          watch.cancel(false);
        }
      }
    });
  }

  private static void answer(Callback callback, Object value) {
    if (value instanceof JSONObject) callback.success((JSONObject) value);
    else if (value instanceof JSONArray) callback.success((JSONArray) value);
    else callback.success(String.valueOf(value));
  }

  /** Whether the connection failed, and not only what the server was asked. */
  private static boolean isLost(Exception e) {
    return e instanceof SshException || e instanceof SshIOException || e instanceof RuntimeException;
  }

  private void invalidateSftpConnection(
    SftpClient failedSftp,
    Exception failure
  ) {
    synchronized (connectionLock) {
      if (failedSftp == null || sftp != failedSftp) return;
      Log.w(TAG, "Invalidating failed SFTP connection", failure);
      closeConnectionQuietly();
    }
  }

  public void close(JSONArray args, Callback callback) {
    host
      .getThreadPool()
      .execute(
        new Runnable() {
          public void run() {
            synchronized (connectionLock) {
              if (ssh != null || sftp != null) {
                closeConnectionQuietly();
                callback.success();
                return;
              }
              callback.success();
            }
          }
        }
      );
  }

  public void isConnected(JSONArray args, Callback callback) {
    host
      .getThreadPool()
      .execute(
        new Runnable() {
          public void run() {
            synchronized (connectionLock) {
              if (
                ssh != null &&
                ssh.isConnected() &&
                sftp != null &&
                !sftp.isClosed()
              ) {
                callback.success(connectionID);
                return;
              }

              callback.success(0);
            }
          }
        }
      );
  }

  public String errMessage(Exception e) {
    String res = e.getMessage();
    if (res == null || res.equals("")) {
      return e.toString();
    }

    return res;
  }
}
