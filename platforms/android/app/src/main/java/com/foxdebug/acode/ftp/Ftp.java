package com.foxdebug.acode.ftp;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import com.foxdebug.acode.runtime.BridgeContext;
import com.foxdebug.acode.runtime.Callback;
import com.foxdebug.acode.runtime.RuntimeBaseApplication;
import com.foxdebug.acode.runtime.Service;
import com.foxdebug.acode.security.TrustDialog;
import java.io.File;
import java.net.URI;
import java.util.HashMap;
import java.util.Map;
import org.apache.commons.net.ftp.FTPClient;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** FTP and FTPS for the app's page. */
public class Ftp extends Service {

    private final Map<String, FtpConnection> connections = new HashMap<>();
    private Activity activity;

    @Override
    public void initialize(BridgeContext bridgeContext) {
        super.initialize(bridgeContext);
        activity = bridgeContext.getWebActivity();
    }

    @Override
    public boolean execute(String action, JSONArray args, Callback callback) {
        RuntimeBaseApplication.getThreadPool().execute(() -> {
            try {
                Object result = run(action, args);
                if (result == null) callback.success();
                else callback.success(result);
            } catch (FtpRefusal refusal) {
                callback.error(describe(refusal));
            } catch (Exception error) {
                callback.error(error.getMessage() == null ? error.toString() : error.getMessage());
            }
        });
        return true;
    }

    private Object run(String action, JSONArray args) throws Exception {
        String id = args.optString(0);
        switch (action) {
            case "connect":
                return connect(args);
            case "isConnected":
                return find(id) == null ? 0 : 1;
            case "disconnect":
                disconnect(id);
                return null;
        }
        FtpConnection server = find(id);
        if (server == null) throw new FtpRefusal("FTP client not found.");
        switch (action) {
            case "getWorkingDirectory":
                return server.folder();
            case "changeDirectory":
                server.enter(path(server, args, 1));
                return null;
            case "changeToParentDirectory":
                server.enter(path(server, args, 1) + "/..");
                return null;
            case "getKeepAlive":
                return server.run(client -> (int) client.getControlKeepAliveTimeoutDuration().getSeconds());
            default:
                return server.run(client -> run(action, args, server, client));
        }
    }

    private Object run(String action, JSONArray args, FtpConnection server, FTPClient client) throws Exception {
        String path = path(server, args, 1);
        switch (action) {
            case "listDirectory":
                return FtpFiles.list(client, path);
            case "getStat":
                return FtpFiles.stat(client, path);
            case "exists":
                return FtpFiles.exists(client, path) ? 1 : 0;
            case "downloadFile":
                FtpFiles.download(client, path, local(args, 2));
                return null;
            case "uploadFile":
                FtpFiles.upload(client, local(args, 1), path(server, args, 2));
                return null;
            case "createDirectory":
                FtpFiles.createFolder(client, path);
                return null;
            case "rename":
                FtpFiles.rename(client, path, path(server, args, 2));
                return path(server, args, 2);
            case "deleteFile":
                FtpFiles.deleteFile(client, path);
                return null;
            case "deleteDirectory":
                FtpFiles.deleteFolder(client, path);
                return null;
            case "sendNoOp":
                FtpFiles.check(client, client.sendNoOp());
                return null;
            case "execCommand":
                client.sendCommand(args.optString(1));
                return client.getReplyString();
            default:
                throw new FtpRefusal("Unknown FTP action: " + action);
        }
    }

    private String connect(JSONArray args) throws Exception {
        SharedPreferences certificates = activity.getSharedPreferences("ftps_certificates", Context.MODE_PRIVATE);
        FtpConnection server = known(new FtpConnection(
            args.getString(0), args.getInt(1), args.optString(2), args.optString(3), args.optString(4),
            args.optString(5), certificates, FtpTrust.ofAndroid(),
            (title, message) -> TrustDialog.ask(activity, title, message)
        ), args.optString(3));
        server.open();
        return server.id;
    }

    /** The connection that is there already, unless the password is another one now. */
    private synchronized FtpConnection known(FtpConnection server, String password) {
        FtpConnection known = connections.get(server.id);
        if (known != null && known.hasPassword(password)) return known;
        connections.put(server.id, server);
        return server;
    }

    private synchronized FtpConnection find(String id) {
        return connections.get(id);
    }

    private void disconnect(String id) {
        FtpConnection server;
        synchronized (this) {
            server = connections.remove(id);
        }
        if (server != null) server.close();
    }

    /** A line break in a name would start another command. */
    private static String path(FtpConnection server, JSONArray args, int index) throws FtpRefusal {
        String path = args.optString(index);
        if (path.indexOf('\n') >= 0 || path.indexOf('\r') >= 0) {
            throw new FtpRefusal("FTP cannot use a name with a line break.");
        }
        if (!path.startsWith("/")) path = server.folder().replaceAll("/+$", "") + "/" + path;
        return path.length() > 1 ? path.replaceAll("(?<!^)/+$", "") : path;
    }

    private static JSONObject describe(FtpRefusal refusal) {
        Map<String, Object> error = new HashMap<>();
        error.put("message", refusal.getMessage());
        error.put("nonRetryable", true);
        return new JSONObject(error);
    }

    private static File local(JSONArray args, int index) throws JSONException {
        return new File(URI.create(args.getString(index)));
    }
}
