ALPINE_ROOT=${ALPINE_ROOT:-$PREFIX/alpine}
export PATH=/bin:/sbin:/usr/bin:/usr/sbin:/usr/share/bin:/usr/share/sbin:/usr/local/bin:/usr/local/sbin:/system/bin:/system/xbin:$PREFIX/local/bin
export PS1="\[\e[38;5;46m\]\u\[\033[39m\]@localhost \[\033[39m\]\w \[\033[0m\]\\$ "
export HOME=/public
export TERM=xterm-256color

INSTALLING=false
FAILSAFE=false
PREPARE=false

# Parse internal flags
while [ $# -gt 0 ]; do
    case "$1" in
        --installing)
            INSTALLING=true
            shift
            ;;
        --failsafe)
            FAILSAFE=true
            shift
            ;;
        --prepare)
            PREPARE=true
            shift
            ;;
        --)
            shift
            break
            ;;
        *)
            break
            ;;
    esac
done

# If a command was supplied, execute it and exit
# without it Executor will break
if [ "$INSTALLING" != true ] && [ $# -gt 0 ] && [ "${1#--}" = "$1" ]; then
    exec "$@"
fi

required_packages="bash command-not-found tzdata wget curl libstdc++"
if [ "$ALPINE_ROOT" = "/" ]; then
    required_packages="$required_packages procps-ng tar gzip"
    # Optional defaults must not prevent terminal setup, including under set -e.
    (
        npm_config_file="$PREFIX/npmrc"
        if [ ! -e "$npm_config_file" ]; then
            for legacy_config in "/etc/npmrc" "/usr/etc/npmrc"; do
                if [ -f "$legacy_config" ]; then
                    cp "$legacy_config" "$npm_config_file" || exit 1
                    break
                fi
            done
        fi
        # Project/user npmrc files and CLI flags can override these defaults.
        for setting in loglevel=info foreground-scripts=true; do
            key=${setting%%=*}
            if ! grep -Eq "^[[:space:]]*$key[[:space:]]*=" "$npm_config_file" 2>/dev/null; then
                printf '\n%s\n' "$setting" >> "$npm_config_file" || exit 1
            fi
        done
    ) || echo "Unable to configure optional npm defaults; continuing terminal setup." >&2
fi
missing_packages=""

installed_packages=" $(apk info -e $required_packages 2>/dev/null | tr '\n' ' ') "

for pkg in $required_packages; do
    case "$installed_packages" in
        *" $pkg "*) ;;
        *) missing_packages="$missing_packages $pkg" ;;
    esac
done

if [ -n "$missing_packages" ]; then
    echo -e "\e[34;1m[*] \e[0mInstalling important packages\e[0m"
    apk update && apk upgrade
    if ! apk add $missing_packages || ! apk info -e $required_packages >/dev/null 2>&1; then
        echo "Failed to install required Alpine packages." >&2
        if [ "$INSTALLING" = true ] || [ "$PREPARE" = true ]; then
            exit 1
        fi
    else
        echo -e "\e[32;1m[+] \e[0mSuccessfully installed\e[0m"
    fi
    echo -e "\e[34m[*] \e[0mUse \e[32mapk\e[0m to install new packages\e[0m"
fi


if [ ! -f /linkerconfig/ld.config.txt ]; then
    mkdir -p /linkerconfig
    touch /linkerconfig/ld.config.txt
fi


if [ "$INSTALLING" = true ]; then
    echo "Configuring timezone..."

    if [ -n "$ANDROID_TZ" ] && [ -f "/usr/share/zoneinfo/$ANDROID_TZ" ]; then
        ln -sf "/usr/share/zoneinfo/$ANDROID_TZ" /etc/localtime
        echo "$ANDROID_TZ" > /etc/timezone
        echo "Timezone set to: $ANDROID_TZ"
    else
        echo "Failed to detect timezone"
    fi

    mkdir -p "$PREFIX/.configured"

    if [ ! -f "$HOME/.bashrc" ]; then
       touch "$HOME/.bashrc" && chmod 644 "$HOME/.bashrc"
    fi
fi



    if [ "$INSTALLING" != true ]; then
        echo "$$" > "$PREFIX/pid"
        chmod +x "$PREFIX/axs"
    fi

    # Short lines so the welcome fits a narrow phone or the bottom panel.
    cat <<EOF > "$ALPINE_ROOT/etc/kite_motd"
Kite terminal · Alpine Linux
  kite-install <x> install a package or command
  apk search <q>   find a package
  kite-home        copy this folder to Kite's
                   storage, where npm works
  kite <path>      open in the editor
  kite-apk help    make an Android app
  Missing a command? Kite offers to install it.

EOF

    # Kite helpers are rewritten on every start so updates reach old installs.
    mkdir -p "$ALPINE_ROOT/usr/local/bin" "$ALPINE_ROOT/etc/profile.d"

    # proot already runs as root; many install scripts still call sudo.
    if [ ! -e "$ALPINE_ROOT/usr/bin/sudo" ]; then
        cat <<'SUDO' > "$ALPINE_ROOT/usr/local/bin/sudo"
#!/bin/sh
# Kite: everything already runs as root here, so sudo just runs the command.
while [ $# -gt 0 ]; do
    case "$1" in
        -E|-H|-S|-n|-k|--preserve-env|--preserve-env=*) shift ;;
        -u) shift 2 ;;
        --) shift; break ;;
        *) break ;;
    esac
done
[ $# -eq 0 ] && exit 0
exec "$@"
SUDO
        chmod +x "$ALPINE_ROOT/usr/local/bin/sudo"
    fi

    # Alpine marks its Python as externally managed; let pip install anyway.
    if [ ! -f "$ALPINE_ROOT/etc/pip.conf" ]; then
        printf '[global]\nbreak-system-packages = true\nroot-user-action = ignore\n' > "$ALPINE_ROOT/etc/pip.conf"
    fi

    # Android names another owner for files in the phone's storage, and git
    # refuses to work in such a project. Only one user exists here.
    if ! grep -q '^\[safe\]' "$ALPINE_ROOT/etc/gitconfig" 2>/dev/null; then
        printf '[safe]\n\tdirectory = *\n' >> "$ALPINE_ROOT/etc/gitconfig"
    fi

    cat <<'PROFILE' > "$ALPINE_ROOT/etc/profile.d/kite.sh"
# Kite: user-level bin folders that pip, npm, go, cargo and bun install into.
for kite_dir in "$HOME/.local/bin" "$HOME/.npm-global/bin" "$HOME/go/bin" "$HOME/.cargo/bin" "$HOME/.bun/bin" "$HOME/.deno/bin"; do
    case ":$PATH:" in
        *":$kite_dir:"*) ;;
        *) PATH="$PATH:$kite_dir" ;;
    esac
done
export PATH
unset kite_dir
export PIP_BREAK_SYSTEM_PACKAGES=1
export PIP_ROOT_USER_ACTION=ignore
PROFILE

    cat <<'INSTALL' > "$ALPINE_ROOT/usr/local/bin/kite-install"
#!/bin/sh
# kite-install <command|package>... finds the Alpine package and installs it.
if [ $# -eq 0 ]; then
    echo "Usage: kite-install <command or package>..."
    exit 1
fi
known() { [ -n "$(apk search -x "$1" 2>/dev/null)" ]; }

package_for() {
    if known "$1"; then echo "$1"; return; fi
    apk search -x "cmd:$1" 2>/dev/null | head -n 1 | sed -E 's/-[0-9].*$//'
}

# apk ends with an error when a single file did not unpack, also when the
# program itself is fine. And its list may name versions that are gone.
install() {
    apk add "$1" && return 0
    if ! apk info -e "$1" >/dev/null 2>&1; then
        echo "Kite: that did not work. Trying again with a fresh list of packages..." >&2
        apk update >/dev/null 2>&1 && apk add "$1" && return 0
        apk info -e "$1" >/dev/null 2>&1 || return 1
    fi
    echo "Kite: $1 is there, but apk reported an error. Repairing it once..." >&2
    apk fix && return 0
    echo "Kite: apk still reports an error in a part of $1. It may work anyway: try it." >&2
}

status=0
for name in "$@"; do
    pkg=$(package_for "$name")
    if [ -z "$pkg" ]; then
        apk update >/dev/null 2>&1
        pkg=$(package_for "$name")
    fi
    if [ -z "$pkg" ]; then
        echo "No Alpine package for '$name'. Try: pip install $name  or  npm i -g $name" >&2
        status=1
    elif ! install "$pkg"; then
        echo "Kite: $pkg was not installed. Check the internet and the free storage, then run: kite-install $pkg" >&2
        status=1
    fi
done
exit $status
INSTALL
    chmod +x "$ALPINE_ROOT/usr/local/bin/kite-install"

    # The kite command. Kite owns it: a copy of another version is replaced, a
    # launcher the user wrote (no Kite header) is left alone.
    KITE_BIN="$ALPINE_ROOT/usr/local/bin/kite"
    if [ -f "$PREFIX/kite.sh" ] && ! cmp -s "$PREFIX/kite.sh" "$KITE_BIN"; then
        if [ ! -e "$KITE_BIN" ] || grep -q '^# kite - Open files/folders in Kite editor' "$KITE_BIN"; then
            mkdir -p "$ALPINE_ROOT/usr/local/bin"
            cp "$PREFIX/kite.sh" "$KITE_BIN" && chmod +x "$KITE_BIN"
        fi
    fi

    # The kite-apk command, which makes Android apps, and its source.
    if [ -f "$PREFIX/kite-apk-kite-apk.sh" ]; then
        mkdir -p "$ALPINE_ROOT/usr/local/share/kite-apk"
        for part in "$PREFIX"/kite-apk-*; do
            to="$ALPINE_ROOT/usr/local/share/kite-apk/${part##*/kite-apk-}"
            cmp -s "$part" "$to" || cp "$part" "$to"
        done
        cp "$PREFIX/kite-apk-kite-apk.sh" "$ALPINE_ROOT/usr/local/bin/kite-apk" &&
            chmod +x "$ALPINE_ROOT/usr/local/bin/kite-apk"
    fi

    # Create initrc if it doesn't exist
    #initrc runs in bash so we can use bash features
# initrc belongs to Kite (users customise ~/.bashrc), so a newer version
# replaces it.
if ! grep -q 'kite-initrc-v5' "$ALPINE_ROOT/initrc" 2>/dev/null; then
    cat <<'EOF' > "$ALPINE_ROOT/initrc"
# kite-initrc-v5
# Source rc files if they exist

if [ -f "/etc/profile" ]; then
    source "/etc/profile"
fi

# Environment setup
export PATH=$PATH:/bin:/sbin:/usr/bin:/usr/sbin:/usr/share/bin:/usr/share/sbin:/usr/local/bin:/usr/local/sbin

export HOME=/public
export TERM=xterm-256color
SHELL=/bin/bash
export PIP_BREAK_SYSTEM_PACKAGES=1

# Default prompt with fish-style path shortening (~/p/s/components)
# To use custom prompts (Starship, Oh My Posh, etc.), just init them in ~/.bashrc:
#   eval "$(starship init bash)"
_shorten_path() {
    local path="$PWD"

    if [[ "$HOME" != "/" && "$path" == "$HOME" ]]; then
        echo "~"
        return
    elif [[ "$HOME" != "/" && "$path" == "$HOME/"* ]]; then
        path="~${path#$HOME}"
    fi

    [[ "$path" == "~" ]] && echo "~" && return

    local parts result=""
    IFS='/' read -ra parts <<< "$path"
    local len=${#parts[@]}

    for ((i=0; i<len; i++)); do
        [[ -z "${parts[i]}" ]] && continue
        if [[ $i -lt $((len-1)) ]]; then
            result+="${parts[i]:0:1}/"
        else
            result+="${parts[i]}"
        fi
    done

    [[ "$path" == /* ]] && echo "/$result" || echo "$result"
}

PROMPT_COMMAND='_PS1_PATH=$(_shorten_path); _PS1_EXIT=$?'

# Display MOTD if available
if [ -s /etc/kite_motd ]; then
    cat /etc/kite_motd
fi

check_binary_execution() {
    local cmd="$1"
    local cmd_path=""

    # Ignore shell builtins, keywords, etc.
    [[ -z "$cmd" ]] && return

    # If user executed a path directly (./foo, /path/foo)
    if [[ "$cmd" == */* ]]; then
        cmd_path="$(realpath "$cmd" 2>/dev/null)"
    else
        cmd_path="$(command -v "$cmd" 2>/dev/null)"

        # Resolve symlinks/relative paths
        if [[ -n "$cmd_path" ]]; then
            cmd_path="$(realpath "$cmd_path" 2>/dev/null)"
        fi
    fi

    [[ -z "$cmd_path" ]] && return
    [[ ! -f "$cmd_path" ]] && return

    if [[ "$cmd_path" == /storage/* ]] || \
       [[ "$cmd_path" == /sdcard/* ]]; then
        echo -e "\e[33mKite: $cmd_path is in the phone's storage, which cannot run programs. Use kite-home to go on with a copy in Kite's own storage.\e[0m" >&2
    fi
}

_kite_preexec() {
    # Skip commands executed by the trap itself
    [[ "$BASH_COMMAND" == trap* ]] && return

    local cmd="${BASH_COMMAND%% *}"
    connect_agent "$cmd"
    check_binary_execution "$cmd"
    check_package_storage
}

# A coding agent gets Kite's tools before its first start, however it was
# installed. Only once: who takes them out again does not get them back.
connect_agent() {
    case "$1" in
        claude|codex|gemini|qwen|opencode|kilo|copilot|cline|cursor-agent|crush|kimi|hermes|goose) ;;
        *) return ;;
    esac
    [ -e "$HOME/.kite/connected/$1" ] && return
    command -v "$1" >/dev/null && kite connect "$1" >/dev/null 2>&1
}

# npm and virtualenvs need links and programs; say so before they fail.
check_package_storage() {
    case "$PWD/" in /sdcard/*|/storage/*) ;; *) return ;; esac
    [ -n "$_KITE_SAID_STORAGE" ] && return
    case "$BASH_COMMAND" in
        *" -g"*|*" --global"*|*" --no-bin-links"*) return ;;
        npm\ i*|npm\ ci*|npm\ add*|npm\ create*|pnpm\ i*|pnpm\ add*|yarn|yarn\ install*|yarn\ add*|bun\ i*|bun\ add*|python*\ -m\ venv*|virtualenv\ *) ;;
        *) return ;;
    esac
    _KITE_SAID_STORAGE=1
    echo -e "\e[33mKite: the phone's storage has no links and runs no programs, so this usually fails here. Run \e[1mkite-home\e[0;33m first: it copies this folder to Kite's own storage and goes there.\e[0m" >&2
}

# Copies a folder to Kite's own storage, goes there and opens it.
shopt -s extglob
kite-home() {
    local from to count=2
    from="$(realpath "${1:-$PWD}" 2>/dev/null)"
    if [ ! -d "$from" ]; then
        echo "Usage: kite-home [folder]" >&2
        return 1
    fi
    case "$from" in
        /sdcard|/storage|/storage/emulated|/storage/emulated/[0-9]*([0-9])|/storage/self|/storage/self/primary|/storage/+([^/]))
            echo "This is the whole storage. Go to your project's folder first." >&2
            return 1
            ;;
        /sdcard/*|/storage/*) ;;
        *) echo "$from is not in the phone's storage: npm works here."; return 0 ;;
    esac
    to="$HOME/$(basename "$from")"
    while [ -e "$to" ]; do
        to="$HOME/$(basename "$from")-$count"
        count=$((count + 1))
    done
    echo "Copying to $to (without node_modules and virtualenvs)..."
    mkdir -p "$to" || return 1
    if ! (cd "$from" && set -o pipefail && tar --exclude=node_modules --exclude=.venv --exclude=venv --exclude=__pycache__ -cf - . | tar -xf - -C "$to"); then
        echo "Not everything could be copied. What is there: $to. The original is unchanged." >&2
        return 1
    fi
    cd "$to" || return 1
    echo "Done. You are in the copy now; the original is unchanged."
    if command -v kite >/dev/null; then kite .; fi
}

# Only Android storage needs the check; it costs two subshells per command.
if [ -d /sdcard ] || [ -d /storage ]; then
    # Preserve any existing DEBUG trap and append our handler instead of overwriting it.
    # This avoids clobbering user-installed preexec hooks (starship, fzf, bash-preexec, etc.).
    __kite_existing_debug_trap="$(trap -p DEBUG 2>/dev/null)"
    if [[ -n "${__kite_existing_debug_trap}" ]]; then
        __kite_existing_cmd="$(printf "%s" "${__kite_existing_debug_trap}" | sed -E "s/.*'((.*)?)'.*/\1/")"
    else
        __kite_existing_cmd=""
    fi

    # Only add our handler if it's not already present
    if [[ "${__kite_existing_cmd}" != *"_kite_preexec"* ]]; then
        if [[ -n "${__kite_existing_cmd}" ]]; then
            trap "${__kite_existing_cmd}; _kite_preexec" DEBUG
        else
            trap '_kite_preexec' DEBUG
        fi
    fi
    unset __kite_existing_debug_trap __kite_existing_cmd
fi

# Command-not-found handler. Offers a package only for words that look like
# commands typed at the prompt: pasted code (const, age:, Create(...)) gets
# the plain bash message and no install advice.
command_not_found_handle() {
    local cmd="$1" pkg="" answer=""
    local green="\e[1;32m" reset="\e[0m"

    case "$cmd" in
        const|let|var|function|return|import|export|class|async|await|new|this|true|false|null|undefined|def|elif|print|from|public|private|static|void|int|package|module|require|console.*|document.*|window.*)
            echo "bash: $cmd: command not found (this looks like code; paste it into a file instead)" >&2
            return 127
            ;;
    esac
    if ! [[ "$cmd" =~ ^[a-z0-9][a-z0-9._+-]*$ ]] || ! [ -t 0 ] || ! [ -t 1 ]; then
        echo "bash: $cmd: command not found" >&2
        return 127
    fi

    pkg=$(apk search -x "cmd:$cmd" 2>/dev/null | head -n 1 | sed -E 's/-[0-9].*$//')
    if [ -z "$pkg" ]; then
        echo "bash: $cmd: command not found" >&2
        return 127
    fi

    printf "'%s' is not installed. It is in the Alpine package ${green}%s${reset}.\nDownload and install it now? [y/N] " "$cmd" "$pkg" >&2
    read -r answer
    case "$answer" in
        y|Y|yes)
            kite-install "$pkg"
            hash -r
            # apk reports an error for a single file: what counts is the command.
            if type -P "$cmd" >/dev/null; then
                "$@"
                return $?
            fi
            ;;
        *)
            echo "Not installed. Install later with: kite-install $pkg" >&2
            ;;
    esac
    return 127
}

# Replicate behaviour of termux (non standard)
alias clear='reset'

# Source user configs AFTER defaults (so user can override everything)
if [ -f /etc/bash/bashrc ]; then
    source /etc/bash/bashrc
fi

if [ -f "$HOME/.bashrc" ]; then
    source "$HOME/.bashrc"
fi

EOF
fi

# Add PS1 only if not already present
if ! grep -q 'PS1=' "$ALPINE_ROOT/initrc"; then
    # Smart path shortening (fish-style: ~/p/s/components)
    echo 'PS1="\[\033[1;32m\]\u\[\033[0m\]@localhost \[\033[1;34m\]\$_PS1_PATH\[\033[0m\] \[\$([ \$_PS1_EXIT -ne 0 ] && echo \"\033[31m\")\]\$\[\033[0m\] "' >> "$ALPINE_ROOT/initrc"
    # Simple prompt (uncomment below and comment above if you prefer full paths)
    # echo 'PS1="\[\033[1;32m\]\u\[\033[0m\]@localhost \[\033[1;34m\]\w\[\033[0m\] \$ "' >> "$ALPINE_ROOT/initrc"
fi


chmod +x "$ALPINE_ROOT/initrc"

# The first command after an installation may be the agent's, not a terminal:
# kite, kite-install and the others are there already.
if [ "$INSTALLING" = true ]; then
    echo "Installation completed."
    exit 0
fi

# --prepare only sets up the environment; the caller serves the terminals
if [ "$FAILSAFE" != true ] && [ "$PREPARE" != true ]; then
    #everytime a terminal is started initrc will run
    "$PREFIX/axs" -c "bash --rcfile /initrc -i"
fi
