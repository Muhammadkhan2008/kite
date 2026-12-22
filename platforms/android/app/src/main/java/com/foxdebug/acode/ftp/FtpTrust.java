package com.foxdebug.acode.ftp;

import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManager;
import javax.net.ssl.TrustManagerFactory;
import javax.net.ssl.X509TrustManager;
import okhttp3.internal.tls.OkHostnameVerifier;

/** Accepts what Android trusts for this host, and the certificate the user trusted before. */
final class FtpTrust implements X509TrustManager {

    private final X509TrustManager android;
    private final String host;
    private final String trusted;
    private X509Certificate refused;

    /** @param trusted fingerprint the user agreed to, or null */
    FtpTrust(X509TrustManager android, String host, String trusted) {
        this.android = android;
        this.host = host;
        this.trusted = trusted;
    }

    static X509TrustManager ofAndroid() throws GeneralSecurityException {
        TrustManagerFactory factory = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
        factory.init((KeyStore) null);
        for (TrustManager manager : factory.getTrustManagers()) {
            if (manager instanceof X509TrustManager) return (X509TrustManager) manager;
        }
        throw new GeneralSecurityException("Android has no list of trusted certificates");
    }

    static String fingerprint(X509Certificate certificate) throws GeneralSecurityException {
        StringBuilder text = new StringBuilder();
        for (byte value : MessageDigest.getInstance("SHA-256").digest(certificate.getEncoded())) {
            text.append(text.length() == 0 ? "" : ":").append(String.format("%02X", value));
        }
        return text.toString();
    }

    SSLSocketFactory sockets() throws GeneralSecurityException {
        SSLContext context = SSLContext.getInstance("TLS");
        context.init(null, new TrustManager[] { this }, null);
        return context.getSocketFactory();
    }

    /** The certificate that ended the connection, or null. */
    X509Certificate refused() {
        return refused;
    }

    @Override
    public void checkServerTrusted(X509Certificate[] chain, String type) throws CertificateException {
        try {
            if (fingerprint(chain[0]).equals(trusted)) return;
            android.checkServerTrusted(chain, type);
            if (OkHostnameVerifier.INSTANCE.verify(host, chain[0])) return;
            throw new CertificateException("The certificate is not for " + host);
        } catch (GeneralSecurityException error) {
            refused = chain[0];
            throw error instanceof CertificateException
                ? (CertificateException) error
                : new CertificateException(error);
        }
    }

    @Override
    public void checkClientTrusted(X509Certificate[] chain, String type) throws CertificateException {
        throw new CertificateException("Kite is not a server");
    }

    @Override
    public X509Certificate[] getAcceptedIssuers() {
        return android.getAcceptedIssuers();
    }
}
