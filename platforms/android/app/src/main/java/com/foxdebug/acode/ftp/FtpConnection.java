package com.foxdebug.acode.ftp;

import android.content.SharedPreferences;
import android.os.SystemClock;
import java.io.IOException;
import java.security.cert.X509Certificate;
import java.time.Duration;
import javax.net.ssl.X509TrustManager;
import org.apache.commons.net.ftp.FTP;
import org.apache.commons.net.ftp.FTPClient;
import org.apache.commons.net.ftp.FTPReply;

/**
 * One server. It answers in order, so only one operation may talk to it at a
 * time. A connection the server has closed is opened again when it is needed.
 */
final class FtpConnection {

    interface Operation<T> {
        T run(FTPClient client) throws Exception;
    }

    /** Asks the user; true is yes. */
    interface Question {
        boolean ask(String title, String message) throws InterruptedException;
    }

    private static final int CONNECT_TIMEOUT = 15_000;
    private static final int REPLY_TIMEOUT = 30_000;
    /** A connection used this recently (ms) is not tried out first. */
    private static final long FRESH = 10_000;

    final String id;
    private final String host;
    private final int port;
    private final String user;
    private final String password;
    private final boolean isActive;
    private final boolean isSecure;
    private final SharedPreferences certificates;
    private final X509TrustManager android;
    private final Question question;
    private FTPClient client;
    private String folder;
    private long lastUse;

    FtpConnection(
        String host, int port, String user, String password, String mode, String security,
        SharedPreferences certificates, X509TrustManager android, Question question
    ) {
        this.host = host;
        this.port = port;
        this.user = user;
        this.password = password;
        this.isActive = mode.equals("active");
        this.isSecure = security.equals("ftps");
        this.certificates = certificates;
        this.android = android;
        this.question = question;
        this.id = security + "://" + user + "@" + host + ":" + port + "?" + mode;
    }

    boolean hasPassword(String other) {
        return password.equals(other);
    }

    synchronized void open() throws Exception {
        if (!isAlive()) connect();
    }

    synchronized <T> T run(Operation<T> operation) throws Exception {
        open();
        try {
            T result = operation.run(client);
            lastUse = SystemClock.elapsedRealtime();
            return result;
        } catch (FtpRefusal refusal) {
            throw refusal;
        } catch (IOException | RuntimeException error) {
            // An answer can still be on its way: the next operation must not take it for its own.
            close();
            throw error;
        }
    }

    synchronized void close() {
        FTPClient old = client;
        client = null;
        if (old == null) return;
        try {
            old.disconnect();
        } catch (IOException ignored) {
            // It is gone either way.
        }
    }

    /** The folder relative paths start from: the user's own, until it is changed. */
    synchronized String folder() {
        return folder;
    }

    synchronized void enter(String path) throws Exception {
        folder = run(ftp -> {
            FtpFiles.check(ftp, ftp.changeWorkingDirectory(path));
            return ftp.printWorkingDirectory();
        });
    }

    private boolean isAlive() {
        if (client == null || !client.isConnected()) return false;
        if (SystemClock.elapsedRealtime() - lastUse < FRESH) return true;
        try {
            return client.sendNoOp();
        } catch (IOException error) {
            return false;
        }
    }

    private void connect() throws Exception {
        if (!isSecure) {
            login(new FTPClient());
            return;
        }
        String server = host + ":" + port;
        String trusted = certificates.getString(server, null);
        FtpTrust trust = new FtpTrust(android, host, trusted);
        try {
            login(new FtpsClient(trust.sockets()));
            return;
        } catch (IOException error) {
            if (trust.refused() == null) throw error;
        }
        String shown = FtpTrust.fingerprint(trust.refused());
        if (!question.ask(title(trusted), message(server, trust.refused(), trusted, shown))) {
            throw new FtpRefusal("The certificate of " + server + " is not trusted. The password was not sent.");
        }
        certificates.edit().putString(server, shown).apply();
        login(new FtpsClient(new FtpTrust(android, host, shown).sockets()));
    }

    private void login(FTPClient next) throws IOException {
        close();
        client = next;
        try {
            next.setConnectTimeout(CONNECT_TIMEOUT);
            next.setDefaultTimeout(REPLY_TIMEOUT);
            next.setDataTimeout(Duration.ofMillis(REPLY_TIMEOUT));
            next.setControlKeepAliveTimeout(Duration.ofMinutes(5));
            next.setControlEncoding("UTF-8");
            next.connect(host, port);
            FtpFiles.check(next, FTPReply.isPositiveCompletion(next.getReplyCode()));
            FtpFiles.check(next, next.login(user, password));
            if (next instanceof FtpsClient) ((FtpsClient) next).encryptFiles();
            if (next.hasFeature("UTF8")) next.sendCommand("OPTS", "UTF8 ON");
            next.setListHiddenFiles(true);
            next.setFileType(FTP.BINARY_FILE_TYPE);
            if (isActive) next.enterLocalActiveMode();
            else next.enterLocalPassiveMode();
            String home = next.printWorkingDirectory();
            folder = home == null ? "/" : home;
            lastUse = SystemClock.elapsedRealtime();
        } catch (IOException | RuntimeException error) {
            close();
            throw error;
        }
    }

    private static String title(String trusted) {
        return trusted == null ? "Unknown certificate" : "Certificate changed";
    }

    private static String message(String server, X509Certificate certificate, String trusted, String shown) {
        String why = trusted == null
            ? "Android does not know the certificate of " + server + ". Many private servers use their own."
            : "The certificate of " + server + " is not the one you trusted before. " +
                "The server may have a new one, or somebody is listening in between.\n\nBefore: " + trusted;
        return why + "\n\nIssued to: " + certificate.getSubjectX500Principal().getName() +
            "\nSHA-256: " + shown + "\n\nCompare it with the one of your server before you trust it.";
    }
}
