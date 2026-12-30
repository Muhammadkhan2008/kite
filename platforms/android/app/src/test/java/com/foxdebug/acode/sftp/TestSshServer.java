package com.foxdebug.acode.sftp;

import java.io.File;
import java.io.IOException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.util.Collections;
import org.apache.sshd.common.file.nativefs.NativeFileSystemFactory;
import org.apache.sshd.server.SshServer;
import org.apache.sshd.server.forward.AcceptAllForwardingFilter;
import org.apache.sshd.server.keyprovider.SimpleGeneratorHostKeyProvider;
import org.apache.sshd.server.shell.ProcessShellCommandFactory;
import org.apache.sshd.sftp.server.SftpSubsystemFactory;

/** An SSH server with SFTP on this computer. The password is "right". */
final class TestSshServer implements AutoCloseable {

    private final SshServer server = SshServer.setUpDefaultServer();
    private final ServerSocket door = new ServerSocket(0, 50, InetAddress.getLoopbackAddress());
    /** The connection stands, but nothing comes through any more. */
    volatile boolean isSilent;

    TestSshServer() throws IOException {
        server.setHost("127.0.0.1");
        server.setPort(0);
        server.setKeyPairProvider(new SimpleGeneratorHostKeyProvider());
        server.setPasswordAuthenticator((user, password, session) -> password.equals("right"));
        server.setSubsystemFactories(Collections.singletonList(new SftpSubsystemFactory()));
        server.setCommandFactory(ProcessShellCommandFactory.INSTANCE);
        server.setFileSystemFactory(NativeFileSystemFactory.INSTANCE);
        server.setForwardingFilter(AcceptAllForwardingFilter.INSTANCE);
        server.start();
        start(() -> {
            while (true) {
                Socket phone = door.accept();
                Socket ssh = new Socket("127.0.0.1", server.getPort());
                start(() -> pass(phone, ssh));
                start(() -> pass(ssh, phone));
            }
        });
    }

    int port() {
        return door.getLocalPort();
    }

    int sessions() {
        return server.getActiveSessions().size();
    }

    /** As a server does after a while without work. */
    void hangUp() {
        server.getActiveSessions().forEach(session -> session.close(true));
    }

    private interface Work {
        void run() throws Exception;
    }

    /** What stands still while it is silent never arrives. */
    private void pass(Socket from, Socket to) throws Exception {
        try (from; to) {
            byte[] buffer = new byte[32768];
            int count;
            boolean isCut = false;
            while ((count = from.getInputStream().read(buffer)) != -1) {
                isCut |= isSilent;
                while (isSilent) Thread.sleep(20);
                if (!isCut) to.getOutputStream().write(buffer, 0, count);
            }
        }
    }

    private static void start(Work work) {
        Thread thread = new Thread(() -> {
            try {
                work.run();
            } catch (Exception closed) {
                // The connection ended.
            }
        });
        thread.setDaemon(true);
        thread.start();
    }

    static String path(File file) {
        return file.getAbsolutePath();
    }

    @Override
    public void close() throws IOException {
        door.close();
        server.stop(true);
    }
}
