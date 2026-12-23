#!/bin/bash
# kite-apk - Make Android apps (APK) on the phone
# Kite owns this file and replaces it with every update.

CODE="${KITE_APK_CODE:-/usr/local/share/kite-apk}"
PARTS="${KITE_APK_PARTS:-/opt/kite-apk}"
GOOGLE=https://dl.google.com/dl/android/maven2/com/android/tools
CENTRAL=https://repo1.maven.org/maven2
MIRROR=https://maven-central.storage-download.googleapis.com/maven2
ARSCLIB=io/github/reandroid/ARSCLib/1.4.0/ARSCLib-1.4.0.jar

help() {
    cat <<HELP
kite-apk makes an Android app (APK) from a project, here on the phone.

  kite-apk new web my-app     start an app made of HTML, CSS and JavaScript
  kite-apk new java my-app    start an app in Java (or: kotlin)
  kite-apk build [folder]     make the APK in the folder build/
  kite-apk install [folder]   make the APK and open Android's installer
  kite-apk setup [--yes]      download what it needs (--kotlin for Kotlin too)

A web project is a folder with index.html. Name, id, version, icon (svg or
png), colour and permissions of the app are in its kite-app.json.
A Java or Kotlin project has an AndroidManifest.xml and may use res/, assets/
and .jar files in libs/. Gradle libraries such as androidx are not supported.
The APK is signed with your own key in ~/.kite-apk. Keep a copy of it.
HELP
}

fail() {
    echo "kite-apk: $*" >&2
    exit 1
}

is_ready() {
    command -v javac >/dev/null 2>&1 && [ -s "$PARTS/r8.jar" ] && [ -s "$PARTS/apksig.jar" ] &&
        [ -s "$PARTS/arsclib.jar" ] && [ -s "$PARTS/android.jar" ]
}

# fetch <name> <sha256> <address>...: a file counts only when it is complete.
fetch() {
    local name="$1" sum="$2" address
    shift 2
    [ -s "$PARTS/$name" ] && return 0
    for address in "$@"; do
        echo "Downloading $name"
        if wget -q -O "$PARTS/part" "$address" && echo "$sum  $PARTS/part" | sha256sum -c >/dev/null 2>&1; then
            mv "$PARTS/part" "$PARTS/$name" && return 0
        fi
    done
    rm -f "$PARTS/part"
    fail "$name could not be downloaded. Check the internet connection and the free space, then run: kite-apk setup"
}

ask() {
    local answer
    [ "$YES" = 1 ] && return 0
    [ -t 0 ] || fail "it is not set up yet. Run: kite-apk setup --yes"
    printf 'Download now? [y/N] '
    read -r answer
    case "$answer" in y | Y | yes) return 0 ;; esac
    fail "nothing was downloaded"
}

setup() {
    if ! is_ready; then
        echo "To make apps, kite-apk needs Java 17 and Google's Android parts:"
        echo "about 240 MB to download and 350 MB on the phone, once."
        echo "The Android SDK has its own terms: https://developer.android.com/studio/terms"
        ask
        command -v javac >/dev/null 2>&1 || apk add openjdk17-jdk ||
            fail "Java 17 could not be installed. Alpine has no Java for old 32-bit phones."
        mkdir -p "$PARTS" || fail "$PARTS could not be made"
        fetch r8.jar 1b6a1ae2e088c7821256c71e1e5df7b0d0b1e4ed397bede779bfe116754895ac \
            "$GOOGLE/r8/9.6.3/r8-9.6.3.jar"
        fetch apksig.jar 7ae2e5980c77d853e3513074ee7c822bbdcdcde1668889d17faa7fe8bc8aa821 \
            "$GOOGLE/build/apksig/9.5.3/apksig-9.5.3.jar"
        fetch arsclib.jar 0cc95b160ba4c731a5cadb455f32b79f4e64b4160bc5ec3e5183ea3676b385ce \
            "$CENTRAL/$ARSCLIB" "$MIRROR/$ARSCLIB"
        if [ ! -s "$PARTS/android.jar" ]; then
            fetch platform.zip 37607369a28c5b640b3a7998868d45898ebcb777565a0e85f9acf36f29631d2e \
                https://dl.google.com/android/repository/platform-36_r02.zip
            unzip -o -q -p "$PARTS/platform.zip" android-36/android.jar > "$PARTS/part" &&
                mv "$PARTS/part" "$PARTS/android.jar" || fail "the Android parts could not be unpacked. Is the phone full?"
            rm -f "$PARTS/platform.zip"
        fi
    fi
    if [ "$KOTLIN" = 1 ] && ! command -v kotlinc >/dev/null 2>&1; then
        echo "The Kotlin compiler is another 65 MB to download."
        ask
        sh "$CODE/kotlin.sh" || exit 1
    fi
    echo "Ready to make apps."
}

# The builder is compiled on the phone, again after each update of Kite.
prepare() {
    local version
    version=$(cat "$CODE"/*.java "$CODE"/*.txt | sha256sum | cut -d' ' -f1)
    [ "$(cat "$PARTS/classes/version" 2>/dev/null)" = "$version" ] && return 0
    rm -rf "$PARTS/classes"
    cp "$CODE/MainActivity.java.txt" "$PARTS/" &&
        javac -nowarn -Xlint:-options -d "$PARTS/classes" -cp "$PARTS/r8.jar:$PARTS/apksig.jar:$PARTS/arsclib.jar" \
            "$CODE"/*.java 2>"$PARTS/problems.txt" || fail "the builder could not be prepared: $(cat "$PARTS/problems.txt")"
    echo "$version" > "$PARTS/classes/version"
}

build() {
    local folder="${1:-.}"
    [ -d "$folder" ] || fail "there is no folder $folder"
    if ! is_ready; then (setup) || exit 1; fi
    prepare
    java -Xmx512m -XX:+UseSerialGC -XX:TieredStopAtLevel=1 -Duser.home="$HOME" -Dkite.apk.home="$PARTS" \
        -cp "$PARTS/classes:$PARTS/r8.jar:$PARTS/apksig.jar:$PARTS/arsclib.jar" kite.apk.Main build "$folder"
}

VERB="${1:-help}"
[ $# -gt 0 ] && shift
WORDS=()
for word in "$@"; do
    case "$word" in
        --yes | -y) YES=1 ;;
        --kotlin) KOTLIN=1 ;;
        -*) fail "unknown option $word" ;;
        *) WORDS+=("$word") ;;
    esac
done

case "$VERB" in
    help | -h | --help) help ;;
    setup) setup ;;
    new) . "$CODE/new.sh" "${WORDS[@]}" ;;
    build) build "${WORDS[0]}" ;;
    install)
        build "${WORDS[0]}" || exit 1
        kite install "$(ls -t "${WORDS[0]:-.}"/build/*.apk | head -n 1)"
        ;;
    *) fail "unknown command $VERB. Try: kite-apk help" ;;
esac
