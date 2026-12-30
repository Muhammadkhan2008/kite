---
name: android-app
description: Make an Android app as an APK in Kite, also one that talks to a backend.
icon: android
words: apk, android app
---

1. On the phone the builder is `kite-apk`: apk_setup once, apk_new with kind web, java or kotlin, apk_build. There is no Gradle and no androidx. On a VM with enough memory (4 GB or more) the full Android SDK with Gradle is possible.
2. A web app is the fastest way to a good look: plain HTML, CSS and JavaScript that also runs in an old WebView (Chrome 83). No inset, :has(), top-level await or ?. in places the build warns about.
3. It must feel like an app: safe areas, no text selection on buttons, touch targets of 48 px, a bottom bar for 3-5 main places, the back button goes back inside the app, states for loading, empty, offline and error.
4. With a backend: the address in one place in the code. Android refuses plain http:// unless the app allows it: use HTTPS when there is a domain; for a test on an address without one, allow only that address. The backend must allow the app's origin (CORS). Times out after 15 s with a message and a button to try again. Keep what was loaded last, so the app shows something offline.
5. Never put secrets or database passwords in the app: anyone can read an APK. The backend holds them.
6. Test: build, then check the pages with preview_page, call every address of the backend, and say what only the user can test on the phone after installing.
