#!/bin/sh
# Builds the web bundle and serves it with the mock bridge on http://localhost:8123
set -eu
cd "$(dirname "$0")/../.."
npx rspack --mode development >/dev/null
OUT="${PREVIEW_DIR:-/tmp/codenova-preview}"
rm -rf "$OUT" && cp -r platforms/android/app/src/main/assets/bundle "$OUT"
cp dev/browser-preview/mockAndroid.js "$OUT/mockAndroid.js"
sed -i 's#<head>#<head><script src="./mockAndroid.js"></script>#' "$OUT/index.html"
cd "$OUT" && exec python3 -m http.server 8123
