package kite.apk;

import com.android.apksig.ApkSigner;
import com.android.apksig.ApkVerifier;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;
import java.util.HexFormat;
import java.util.List;

/**
 * Signs with the user's own key. Android accepts an update only when it is
 * signed with the key of the installed app, so the key is made once and kept.
 */
final class Signer {

  private static final String ALIAS = "app";

  static void sign(Path unsigned, Path apk, int minSdk) throws Exception {
    Path folder = Path.of(System.getProperty("user.home"), ".kite-apk");
    Path keys = folder.resolve("key.p12");
    Path secret = folder.resolve("password");
    if (!Files.exists(keys)) make(folder, keys, secret);
    char[] password = Disk.read(secret).trim().toCharArray();
    KeyStore store = KeyStore.getInstance("PKCS12");
    try (InputStream input = Files.newInputStream(keys)) {
      store.load(input, password);
    }
    PrivateKey key = (PrivateKey) store.getKey(ALIAS, password);
    X509Certificate certificate = (X509Certificate) store.getCertificate(ALIAS);
    ApkSigner.SignerConfig signer = new ApkSigner.SignerConfig.Builder(
      "APP",
      key,
      List.of(certificate)
    ).build();
    new ApkSigner.Builder(List.of(signer))
      .setInputApk(unsigned.toFile())
      .setOutputApk(apk.toFile())
      .setMinSdkVersion(minSdk)
      .build()
      .sign();
    ApkVerifier.Result result = new ApkVerifier.Builder(apk.toFile()).build().verify();
    if (!result.isVerified()) {
      Files.delete(apk);
      throw new BuildError("the signed app did not pass Android's check: " + result.getErrors());
    }
  }

  private static void make(Path folder, Path keys, Path secret) throws Exception {
    Disk.make(folder);
    Files.setPosixFilePermissions(folder, PosixFilePermissions.fromString("rwx------"));
    byte[] random = new byte[24];
    new SecureRandom().nextBytes(random);
    Disk.write(secret, HexFormat.of().formatHex(random));
    Files.setPosixFilePermissions(secret, PosixFilePermissions.fromString("rw-------"));
    Path fresh = folder.resolve("new.p12");
    Files.deleteIfExists(fresh);
    Process keytool = new ProcessBuilder(
      Path.of(System.getProperty("java.home"), "bin", "keytool").toString(),
      "-genkeypair", "-alias", ALIAS, "-keyalg", "RSA", "-keysize", "2048",
      "-validity", "10950", "-storetype", "PKCS12", "-dname", "CN=App made with Kite",
      "-keystore", fresh.toString(), "-storepass:file", secret.toString()
    ).redirectErrorStream(true).start();
    String output = new String(keytool.getInputStream().readAllBytes());
    if (keytool.waitFor() != 0) throw new BuildError("no signing key could be made: " + output);
    Files.move(fresh, keys);
    Main.say("Key      made " + keys + ". Keep a copy of this folder: without it");
    Main.say("         you cannot update an app that is already installed.");
  }
}
