export LD_LIBRARY_PATH=$PREFIX

mkdir -p "$PREFIX/tmp"
mkdir -p "$PREFIX/alpine/tmp"
mkdir -p "$PREFIX/public"

export PROOT_TMP_DIR=$PREFIX/tmp

export PROOT="$NATIVE_DIR/libproot.so"

if [ -f "$NATIVE_DIR/libloader.so" ]; then
    export PROOT_LOADER="$NATIVE_DIR/libloader.so"
fi

if [ -f "$NATIVE_DIR/libloader32.so" ]; then
    export PROOT_LOADER_32="$NATIVE_DIR/libloader32.so"
fi

if [ -e "$PREFIX/libtalloc.so.2" ] || [ -L "$PREFIX/libtalloc.so.2" ]; then
    rm -f "$PREFIX/libtalloc.so.2"
fi

ARGS="--kill-on-exit"



for system_mnt in /apex /odm /product /system /system_ext /vendor /linkerconfig/ld.config.txt /linkerconfig/com.android.art/ld.config.txt /plat_property_contexts /property_contexts; do

 if [ -e "$system_mnt" ]; then
  system_mnt=$(realpath "$system_mnt")
  ARGS="$ARGS -b ${system_mnt}"
 fi
done




unset system_mnt

ARGS="$ARGS -b /sdcard"
ARGS="$ARGS -b /storage"
ARGS="$ARGS -b /dev"
ARGS="$ARGS -b /dev/urandom:/dev/random"
ARGS="$ARGS -b /proc"
ARGS="$ARGS -b /sys"
ARGS="$ARGS -b $NATIVE_DIR"

# Not all of $PREFIX and not /data: next to Linux, Kite keeps its settings, its
# sign-ins and its extensions, which are code that runs in the app. Android
# sees one user in both, so a program in the terminal, such as a coding agent,
# could change them. Only what the start needs is there.
[ -e "$PREFIX/pid" ] || : > "$PREFIX/pid"
# "public" is not in this list: it is /public there, and with two names
# programs get the one that no tool of Kite knows.
for own in alpine tmp axs-key pid init-alpine.sh kite.sh; do
    if [ -e "$PREFIX/$own" ]; then
        ARGS="$ARGS -b $PREFIX/$own"
    fi
done
for own in "$PREFIX"/kite-apk-*; do
    if [ -e "$own" ]; then
        ARGS="$ARGS -b $own"
    fi
done
# The failsafe terminal runs axs without Linux around it, so what Linux could
# change is only a copy of it.
if [ -e "$PREFIX/axs" ]; then
    mkdir -p "$PREFIX/run"
    if ! cmp -s "$PREFIX/axs" "$PREFIX/run/axs"; then
        cp "$PREFIX/axs" "$PREFIX/run/axs-$$" && chmod 700 "$PREFIX/run/axs-$$" &&
            mv -f "$PREFIX/run/axs-$$" "$PREFIX/run/axs"
    fi
    ARGS="$ARGS -b $PREFIX/run/axs:$PREFIX/axs"
fi
# Installs from before 1.0.2 have settings and extensions on shared storage.
app="${PREFIX%/files}"
app="${app##*/}"
mkdir -p "$PREFIX/closed"
for shared in /sdcard "$(realpath /sdcard 2>/dev/null)"; do
    if [ -d "$shared/Android/data/$app" ]; then
        ARGS="$ARGS -b $PREFIX/closed:$shared/Android/data/$app"
    fi
done
unset own app shared

# The same folder in there.
here="$(pwd -P)"
home="$(cd "$PREFIX/public" && pwd -P)"
case "$here/" in
    "$home"/*) here="/public${here#"$home"}" ;;
    /sdcard/* | /storage/*) ;;
    *) here=/public ;;
esac

ARGS="$ARGS -b $PREFIX/public:/public"
ARGS="$ARGS -b $PREFIX/public:/home"
ARGS="$ARGS -b $PREFIX/public:/root"
ARGS="$ARGS -b $PREFIX/alpine/tmp:/dev/shm"


# PRoot canonicalizes every -b host path with realpath(3).  The magic links
# under /proc/self/fd only resolve when the descriptor points at a real file:
# for pipes, sockets, anon inodes or memfds the link target is not a path
# ("pipe:[123]"), so realpath(3) fails with ENOENT, proot drops the binding and
# prints `can't sanitize binding "/proc/self/fd/N"`.  `[ -e ]` follows the magic
# link to the underlying inode and therefore returns true for those descriptors,
# which is why it does not filter them out.  Test the link target the same way
# realpath(3) does instead.
#
# Probe through this shell's own pid ($$), not /proc/self: readlink(1) runs as a
# child process, so for fd 2 its /proc/self/fd/2 is the /dev/null of the
# `2>/dev/null` redirect below rather than the stderr proot inherits.  $$ is
# unchanged by the exec at the end of this script, so it always names the
# process proot will run as.
SELF_PID=$$

can_bind() {
    # Directories (e.g. /proc/self/fd) are canonicalizable as-is.
    if [ -d "$1" ]; then
        return 0
    fi

    # A /proc/self/fd/N magic link is only canonicalizable when it resolves to
    # an existing absolute path; "pipe:[N]", "socket:[N]" and friends are not.
    target=$(readlink "$1" 2>/dev/null) || return 1

    case "$target" in
        /*) [ -e "$target" ] ;;
        *) return 1 ;;
    esac
}

if can_bind "/proc/$SELF_PID/fd"; then
  ARGS="$ARGS -b /proc/self/fd:/dev/fd"
fi

if can_bind "/proc/$SELF_PID/fd/0"; then
  ARGS="$ARGS -b /proc/self/fd/0:/dev/stdin"
fi

if can_bind "/proc/$SELF_PID/fd/1"; then
  ARGS="$ARGS -b /proc/self/fd/1:/dev/stdout"
fi

if can_bind "/proc/$SELF_PID/fd/2"; then
  ARGS="$ARGS -b /proc/self/fd/2:/dev/stderr"
fi


ARGS="$ARGS -r $PREFIX/alpine"
ARGS="$ARGS -0"
ARGS="$ARGS --link2symlink"
ARGS="$ARGS --sysvipc"
ARGS="$ARGS -L"


FAILSAFE=false
INSTALLING=false

for arg in "$@"; do
    case "$arg" in
        --failsafe)
            FAILSAFE=true
            ;;
        --installing)
            INSTALLING=true
            ;;
    esac
done

if [ "$FAILSAFE" = true ] && [ "$INSTALLING" != true ]; then
    echo "$$" > "$PREFIX/pid"

    LINKER="/system/bin/linker64"
    ARCH="$(uname -m)"
    if [ "$ARCH" != "aarch64" ] && [ "$ARCH" != "x86_64" ]; then
        LINKER="/system/bin/linker"
    fi

    exec "$LINKER" "$PREFIX/axs" -c "sh"
elif [ "$INSTALLING" = true ]; then
    "$PROOT" $ARGS -w "$here" /bin/sh "$PREFIX/init-alpine.sh" "$@" || exit $?
    mkdir -p "$PREFIX/.configured"
else
    exec "$PROOT" $ARGS -w "$here" /bin/sh "$PREFIX/init-alpine.sh" "$@"
fi