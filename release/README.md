# Kite releases

## Signing

From 1.7.0, release APKs are signed with Kite's **release key**. Its public
certificate is in this folder:

- `kite-release-cert.pem`: the certificate
- `signing-cert.sha256`: its SHA-256 fingerprint

Check any APK:

```sh
apksigner verify --print-certs Kite-1.7.0.apk
# "Signer #1 certificate SHA-256 digest" must equal signing-cert.sha256
```

The key itself (`kite-release.jks`) and its password are **never** in this
repository. Keep two copies offline. If it is lost, no update can ever be
installed over existing Kite installs again.

## Publishing a release

1. Bump `version` and `versionCode` in `package.json`, add a `## vX.Y.Z`
   section to `CHANGELOG.md`.
2. Push a tag `vX.Y.Z`, or push a signed `Kite-X.Y.Z.apk` as the only file on
   the `release-upload` branch (the workflow then creates the tag on `main`).
   The **Kite release** workflow then:
   - builds and signs in CI when the repository has the secrets
     `KITE_KEYSTORE_B64`, `KITE_KEYSTORE_PASSWORD`, `KITE_KEY_ALIAS`;
     otherwise it takes `Kite-X.Y.Z.apk` from the `release-upload` branch
     (an APK signed on a computer that holds the key);
   - refuses to publish unless the certificate matches
     `signing-cert.sha256`, the package is `com.kite.editor` and the version
     matches the tag;
   - creates the GitHub release with the APK, `SHA256SUMS`, the signature
     report and (CI builds) the JUnit test report;
   - writes `release/update.json` on `main`, which the app's updater reads.

## In-app updates

Kite reads `release/update.json` at most once a day (only when
"Check for app updates" is on), or on **Settings › App settings › Check for
updates now**. It downloads the APK only from this repository's GitHub
releases, checks its size and SHA-256, and opens Android's installer.
Android itself refuses an APK signed with a different key.

## Moving from a debug build (1.6.0 and older)

Builds up to 1.6.0 were signed with a debug key. Android cannot update them
to a release-signed build in place, so the move is a one-time reinstall:

1. In the old Kite: projects on phone storage (`/sdcard/...`) are safe.
   Settings › **Backup & restore** › Backup saves settings, themes and plugins to a file.
   Note your API keys (they are never in backups).
2. Uninstall the old Kite. (App-private data, the Alpine setup and keys
   saved in the app are removed.)
3. Install the newest Kite. Settings › **Backup & restore** › Restore the backup, re-enter API
   keys, and let the terminal install Alpine again on first use.
4. From then on, updates install in place from inside the app.
