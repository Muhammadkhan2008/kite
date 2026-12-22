# Libraries and fonts in the Kite app

Kite's source code, with the build files for everything below that is built
from source: https://github.com/Muhammadkhan2008/kite

| Part | Licence | Project |
| --- | --- | --- |
| Editor code by Foxdebug | MIT (`acode-mit.txt`) | Foxdebug and contributors |
| PRoot (`libproot.so`, `libloader.so`, `libloader32.so`) | GPL-2.0-or-later (`proot-LICENSE`) | github.com/termux/proot, source in `platforms/android/proot` |
| Samba talloc (inside `libproot.so`) | LGPL-3.0-or-later (`talloc-LICENSE`) | talloc.samba.org, source in `platforms/android/proot` |
| AXS terminal server (`libaxs.so`) | MIT | github.com/bajrangCoder/acodex_server |
| Native file, device and runtime code | Apache-2.0 (`native-runtime-LICENSE`) | github.com/apache/cordova-android |
| Native HTTP code | MIT (`advanced-http-LICENSE`) | github.com/silkimen/cordova-plugin-advanced-http |
| AndroidX libraries | Apache-2.0 (`native-runtime-LICENSE`) | developer.android.com/jetpack/androidx |
| OkHttp, Okio | Apache-2.0 | square.github.io/okhttp |
| Apache Commons Codec, IO and Net | Apache-2.0 | commons.apache.org |
| Kotlin standard library | Apache-2.0 | kotlinlang.org |
| Bouncy Castle | Bouncy Castle Licence (MIT style) | bouncycastle.org/licence.html |
| Maverick Synergy SSH client | LGPL-3.0 (`talloc-LICENSE` has the text) | github.com/sshtools/maverick-synergy |
| Java-WebSocket | MIT | github.com/TooTallNate/Java-WebSocket |
| NanoHTTPD | BSD-3-Clause | github.com/NanoHttpd/nanohttpd |
| Google Play Billing and Review libraries | Android Software Development Kit Licence | developer.android.com/studio/terms |
| JetBrains Mono, Fira Code, Cascadia Code, Source Code Pro, Victor Mono | SIL Open Font Licence 1.1 | openfontlicense.org |
| Roboto Mono, MesloLGS NF | Apache-2.0 | apache.org/licenses/LICENSE-2.0 |

The JavaScript packages in the app are listed in `web-packages.txt`, each with
its own licence text.

Alpine Linux, Node.js, the agent CLIs, Ollama and AI models are not part of
the app. They are downloaded only when you install them, from their own
projects and under their own licences.
