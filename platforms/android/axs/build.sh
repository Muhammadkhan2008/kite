#!/bin/bash
# Builds the terminal server (axs) for the three ABIs Kite ships and puts it
# into app/src/store/jniLibs. Needs git, Rust with the Android targets and the
# NDK: ANDROID_NDK=/path/to/ndk/28.2.13676358 bash build.sh
set -e
here=$(cd "$(dirname "$0")" && pwd)
out="$here/../app/src/store/jniLibs"
bin="${ANDROID_NDK:?set it to the NDK folder}/toolchains/llvm/prebuilt/linux-x86_64/bin"
api=26
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

git clone -q https://github.com/bajrangCoder/acodex_server "$work/axs"
cd "$work/axs"
git checkout -q f7a2f39
git apply "$here/kite.patch"
cp "$here/Cargo.lock" Cargo.lock

# 16 KB pages: Android 15 needs them on newer phones.
export RUSTFLAGS="-C relocation-model=pic -C link-arg=-pie -C link-arg=-Wl,-z,max-page-size=16384"
build() { # abi target clang-prefix
	name=$(echo "$2" | tr 'a-z-' 'A-Z_')
	env "CARGO_TARGET_${name}_LINKER=$bin/$3$api-clang" \
		"CC_${2//-/_}=$bin/$3$api-clang" "AR_${2//-/_}=$bin/llvm-ar" \
		cargo build --release --locked --target "$2"
	install -m 755 "target/$2/release/axs" "$out/$1/libaxs.so"
}
build x86_64 x86_64-linux-android x86_64-linux-android
build arm64-v8a aarch64-linux-android aarch64-linux-android
build armeabi-v7a armv7-linux-androideabi armv7a-linux-androideabi
sha256sum "$out"/*/libaxs.so
