package com.foxdebug.acode.ftp;

import java.io.BufferedReader;
import java.io.File;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.math.BigInteger;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.cert.Certificate;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import javax.net.ssl.KeyManagerFactory;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocket;
import javax.security.auth.x500.X500Principal;
import org.bouncycastle.cert.jcajce.JcaX509CertificateConverter;
import org.bouncycastle.cert.jcajce.JcaX509v3CertificateBuilder;
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder;

/**
 * A small FTP server over a folder. It writes down what it is told, and whether
 * that was encrypted. Like vsftpd and ProFTPD it wants files to continue the
 * TLS session of the commands.
 */
final class FakeFtpServer implements AutoCloseable {

    /** "PASS secret" or "TLS PASS secret", in the order they came. */
    final List<String> heard = Collections.synchronizedList(new ArrayList<>());
    X509Certificate certificate;
    volatile boolean hasTls = true;
    volatile boolean refusesDeletes;
    private final ServerSocket door = new ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"));
    private final List<Socket> clients = Collections.synchronizedList(new ArrayList<>());
    private final File root;
    private SSLContext tls;

    FakeFtpServer(File root) throws Exception {
        this.root = root;
        newCertificate();
        start(() -> {
            while (true) {
                Socket client = door.accept();
                clients.add(client);
                start(() -> new Session(client).serve());
            }
        });
    }

    int port() {
        return door.getLocalPort();
    }

    /** What an idle server does to its clients. */
    void hangUp() throws IOException {
        for (Socket client : clients) client.close();
        clients.clear();
    }

    @Override
    public void close() throws IOException {
        door.close();
        hangUp();
    }

    void newCertificate() throws Exception {
        KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
        generator.initialize(2048);
        KeyPair keys = generator.generateKeyPair();
        X500Principal name = new X500Principal("CN=ftp.test");
        long now = System.currentTimeMillis();
        certificate = new JcaX509CertificateConverter().getCertificate(new JcaX509v3CertificateBuilder(
            name, BigInteger.valueOf(now), new Date(now - 86_400_000), new Date(now + 86_400_000), name, keys.getPublic()
        ).build(new JcaContentSignerBuilder("SHA256withRSA").build(keys.getPrivate())));
        KeyStore store = KeyStore.getInstance("PKCS12");
        store.load(null, null);
        store.setKeyEntry("ftp", keys.getPrivate(), new char[0], new Certificate[] { certificate });
        KeyManagerFactory factory = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
        factory.init(store, new char[0]);
        tls = SSLContext.getInstance("TLS");
        tls.init(factory.getKeyManagers(), null, null);
    }

    private interface Job {
        void run() throws Exception;
    }

    private static void start(Job job) {
        Thread thread = new Thread(() -> {
            try {
                job.run();
            } catch (Exception ignored) {
                // The test closed it.
            }
        });
        thread.setDaemon(true);
        thread.start();
    }

    private final class Session {

        private Socket socket;
        private BufferedReader in;
        private OutputStream out;
        private ServerSocket data;
        private Socket active;
        private String folder = "/home";
        private String from;
        private boolean isPrivate;

        Session(Socket socket) throws IOException {
            use(socket);
        }

        private void use(Socket next) throws IOException {
            socket = next;
            in = new BufferedReader(new InputStreamReader(next.getInputStream(), StandardCharsets.UTF_8));
            out = next.getOutputStream();
        }

        void serve() throws Exception {
            say("220 ready");
            for (String line; (line = in.readLine()) != null;) {
                heard.add((socket instanceof SSLSocket ? "TLS " : "") + line);
                int space = line.indexOf(' ');
                String word = space < 0 ? line : line.substring(0, space);
                answer(word, space < 0 ? "" : line.substring(space + 1));
            }
        }

        private void answer(String word, String value) throws Exception {
            switch (word) {
                case "AUTH":
                    if (!hasTls) {
                        say("502 no TLS here");
                        return;
                    }
                    say("234 go");
                    use(encrypt(socket));
                    return;
                case "USER": say("331 password?"); return;
                case "PASS": say(value.equals("right") ? "230 hello" : "530 Login incorrect."); return;
                case "PROT": isPrivate = value.equals("P"); say("200 ok"); return;
                case "FEAT": say("211-can\r\n UTF8\r\n211 end"); return;
                case "PWD": say("257 \"" + folder + "\""); return;
                case "SYST": say("215 UNIX Type: L8"); return;
                case "CWD":
                    if (file(value).isDirectory()) folder = value;
                    done(file(value).isDirectory());
                    return;
                case "PASV":
                    data = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"));
                    say("227 at (127,0,0,1," + data.getLocalPort() / 256 + "," + data.getLocalPort() % 256 + ")");
                    return;
                case "PORT":
                    String[] at = value.split(",");
                    active = new Socket("127.0.0.1", Integer.parseInt(at[4]) * 256 + Integer.parseInt(at[5]));
                    say("200 ok");
                    return;
                case "LIST": send(list(file(folder)).getBytes(StandardCharsets.UTF_8)); return;
                case "RETR":
                    if (file(value).isFile()) send(Files.readAllBytes(file(value).toPath()));
                    else say("550 No such file.");
                    return;
                case "STOR": receive(file(value)); return;
                case "MKD": done(file(value).mkdir()); return;
                case "DELE": done(!refusesDeletes && !isFolder(file(value)) && file(value).delete()); return;
                case "RMD": done(!refusesDeletes && isFolder(file(value)) && file(value).delete()); return;
                case "RNFR": from = value; say("350 to?"); return;
                case "RNTO": done(file(from).renameTo(file(value))); return;
                default: say("200 ok");
            }
        }

        private void done(boolean isDone) throws IOException {
            say(isDone ? "250 done" : "550 Permission denied.");
        }

        private void send(byte[] bytes) throws IOException {
            say("150 here it comes");
            try (Socket target = files(); OutputStream stream = target.getOutputStream()) {
                stream.write(bytes);
            }
            say("226 sent");
        }

        private void receive(File file) throws IOException {
            if (!file.getParentFile().isDirectory()) {
                say("553 Could not create file.");
                return;
            }
            say("150 send it");
            try (Socket source = files()) {
                Files.copy(source.getInputStream(), file.toPath(), StandardCopyOption.REPLACE_EXISTING);
            }
            say("226 stored");
        }

        private Socket files() throws IOException {
            Socket plain = active;
            active = null;
            if (plain == null) {
                try (ServerSocket waiting = data) {
                    plain = waiting.accept();
                }
            }
            if (!isPrivate) return plain;
            SSLSocket secure = encrypt(plain);
            byte[] session = ((SSLSocket) socket).getSession().getId();
            if (!Arrays.equals(session, secure.getSession().getId())) {
                secure.close();
                throw new IOException("session reuse required");
            }
            return secure;
        }

        private SSLSocket encrypt(Socket plain) throws IOException {
            SSLSocket secure = (SSLSocket) tls.getSocketFactory().createSocket(plain, null, plain.getPort(), true);
            secure.setUseClientMode(false);
            secure.startHandshake();
            return secure;
        }

        private void say(String text) throws IOException {
            out.write((text + "\r\n").getBytes(StandardCharsets.UTF_8));
            out.flush();
        }
    }

    private File file(String path) {
        return new File(root, path);
    }

    private static boolean isFolder(File file) {
        return file.isDirectory() && !Files.isSymbolicLink(file.toPath());
    }

    private static String list(File folder) throws IOException {
        StringBuilder text = new StringBuilder();
        for (File file : folder.listFiles()) {
            boolean isLink = Files.isSymbolicLink(file.toPath());
            text.append(isLink ? "l" : file.isDirectory() ? "d" : "-").append("rw-r--r-- 1 sam sam ")
                .append(file.length()).append(" Dec 21 10:00 ").append(file.getName())
                .append(isLink ? " -> " + Files.readSymbolicLink(file.toPath()) : "").append("\r\n");
        }
        return text.toString();
    }
}
