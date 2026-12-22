package com.foxdebug.acode.ftp;

import java.io.BufferedWriter;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.net.Socket;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;
import org.apache.commons.net.ftp.FTPClient;
import org.apache.commons.net.ftp.FTPReply;
import org.apache.commons.net.io.CRLFLineReader;

/**
 * FTP over TLS. Commons Net has one too, but its file connections cannot
 * continue the TLS session of the commands, which many servers insist on.
 */
final class FtpsClient extends FTPClient {

    /** Servers on this port expect TLS from the first byte. */
    private static final int IMPLICIT_PORT = 990;
    /** A session of TLS 1.3 can be continued only once or twice, not for every file. */
    private static final String[] PROTOCOLS = { "TLSv1.2" };

    private final SSLSocketFactory sockets;
    private int port;

    FtpsClient(SSLSocketFactory sockets) {
        this.sockets = sockets;
    }

    @Override
    protected void _connectAction_() throws IOException {
        port = getRemotePort();
        if (port == IMPLICIT_PORT) {
            _socket_ = encrypt(_socket_);
            super._connectAction_();
            return;
        }
        super._connectAction_();
        if (sendCommand("AUTH", "TLS") != FTPReply.SECURITY_DATA_EXCHANGE_COMPLETE) {
            throw new FtpRefusal("This server does not offer FTPS. The password was not sent. " + getReplyString());
        }
        _socket_ = encrypt(_socket_);
        _input_ = _socket_.getInputStream();
        _output_ = _socket_.getOutputStream();
        _controlInput_ = new CRLFLineReader(new InputStreamReader(_input_, getControlEncoding()));
        _controlOutput_ = new BufferedWriter(new OutputStreamWriter(_output_, getControlEncoding()));
    }

    /** Lists and files are encrypted from now on. */
    void encryptFiles() throws IOException {
        sendCommand("PBSZ", "0");
        if (sendCommand("PROT", "P") != FTPReply.COMMAND_OK) {
            throw new FtpRefusal("This server does not encrypt files. " + getReplyString());
        }
    }

    @Override
    protected Socket _openDataConnection_(String command, String arg) throws IOException {
        Socket plain = super._openDataConnection_(command, arg);
        // Android finds a TLS session by the address: this one is to be the session of the commands.
        return plain == null ? null : encrypt(new SocketAt(plain, port));
    }

    private Socket encrypt(Socket plain) throws IOException {
        SSLSocket secure = (SSLSocket) sockets.createSocket(plain, _hostname_, port, true);
        try {
            secure.setEnabledProtocols(PROTOCOLS);
            secure.setSoTimeout(plain.getSoTimeout());
            secure.startHandshake();
            return secure;
        } catch (IOException error) {
            secure.close();
            throw error;
        }
    }
}
