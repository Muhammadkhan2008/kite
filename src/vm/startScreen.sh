# Gives this machine a screen the agent can look at and use: display :99 with
# a window manager and a browser. Safe to run again.
export DISPLAY=:99
size=${1:-1280x800}
have() { command -v "$1" >/dev/null 2>&1; }
root() { if [ "$(id -u)" = 0 ]; then "$@"; else sudo -n "$@"; fi; }
browser() { for name in firefox-esr firefox chromium google-chrome; do
	path=$(command -v $name) || continue
	# Ubuntu's own packages of these names only point to the snap store.
	case "$(readlink -f "$path")" in */snap*) continue ;; esac
	head -c 200 "$path" | grep -q snap && continue
	echo $name; return; done; return 1; }

missing=
for need in Xvfb:xvfb xdotool:xdotool openbox:openbox scrot:scrot xterm:xterm wmctrl:wmctrl; do
	have "${need%%:*}" || missing="$missing ${need##*:}"
done
if [ -n "$missing" ] || ! browser >/dev/null; then
	have apt-get || { echo "A screen can be set up by Kite on Debian and Ubuntu only. Install these yourself: xvfb xdotool openbox scrot xterm wmctrl and firefox"; exit 1; }
	root true || { echo "Installing needs sudo without a password, or the login root"; exit 1; }
	if [ "$(awk '/MemTotal/{m=$2}/SwapTotal/{s=$2}END{print m+s}' /proc/meminfo)" -lt 2500000 ] && [ ! -e /kite-swap ]; then
		echo "Little memory: adding 2 GB of swap"
		{ root fallocate -l 2G /kite-swap && root chmod 600 /kite-swap && root mkswap /kite-swap && root swapon /kite-swap; } >/dev/null 2>&1 || echo "Swap could not be added; going on without it"
	fi
	echo "Installing:$missing and a browser"
	export DEBIAN_FRONTEND=noninteractive
	lock="-o DPkg::Lock::Timeout=300"
	root apt-get $lock update -q >/dev/null || exit 1
	root env DEBIAN_FRONTEND=noninteractive apt-get $lock install -yq --no-install-recommends $missing fonts-dejavu-core fonts-noto-color-emoji dbus-x11 ca-certificates curl >/dev/null || exit 1
	if ! browser >/dev/null; then
		. /etc/os-release
		if [ "$ID" = debian ]; then
			root env DEBIAN_FRONTEND=noninteractive apt-get $lock install -yq --no-install-recommends firefox-esr >/dev/null || exit 1
		else
			root install -d -m 0755 /etc/apt/keyrings
			curl -fsSL https://packages.mozilla.org/apt/repo-signing-key.gpg | root tee /etc/apt/keyrings/packages.mozilla.org.asc >/dev/null || exit 1
			echo "deb [signed-by=/etc/apt/keyrings/packages.mozilla.org.asc] https://packages.mozilla.org/apt mozilla main" | root tee /etc/apt/sources.list.d/mozilla.list >/dev/null
			printf 'Package: *\nPin: origin packages.mozilla.org\nPin-Priority: 1000\n' | root tee /etc/apt/preferences.d/mozilla >/dev/null
			root apt-get $lock update -q >/dev/null && root env DEBIAN_FRONTEND=noninteractive apt-get $lock install -yq --no-install-recommends --allow-downgrades firefox >/dev/null || exit 1
		fi
	fi
fi

if ! xdotool getdisplaygeometry >/dev/null 2>&1; then
	rm -f /tmp/.X99-lock
	setsid nohup Xvfb :99 -screen 0 "${size}x24" -nolisten tcp >/dev/null 2>&1 </dev/null &
	for wait in 1 2 3 4 5 6 7 8 9 10; do xdotool getdisplaygeometry >/dev/null 2>&1 && break; sleep 0.5; done
	xdotool getdisplaygeometry >/dev/null 2>&1 || { echo "The screen did not start"; exit 1; }
fi
pgrep -u "$(id -u)" -x openbox >/dev/null || { setsid nohup openbox >/dev/null 2>&1 </dev/null & sleep 1; }
echo "Screen $(xdotool getdisplaygeometry | tr ' ' x), browser: $(browser)"
