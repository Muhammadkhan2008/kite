#!/bin/bash
# kite - Open files/folders in Kite editor
# kite-launcher-v3
# Talks to the Kite app over 127.0.0.1 with the key in the connection file, so
# it works in a terminal, inside a coding agent and in Termux. Kite owns this
# file and replaces it with every update.

CONNECTION="${KITE_CONNECTION:-}"
if [ -z "$CONNECTION" ]; then
    CONNECTION=/etc/kite-connection
    [ -r "$CONNECTION" ] || CONNECTION="$HOME/.kite/connection"
fi

# ask <path> <type>: sends stdin to Kite. Prints the answer, then the status.
ask() {
    local url key
    { read -r url && read -r key; } 2>/dev/null < "$CONNECTION" || return 7
    curl -sS --noproxy '*' --connect-timeout 3 --max-time 330 \
        -H "Authorization: Bearer $key" -H "Content-Type: $2" \
        --data-binary @- -w '\n%{http_code}' "$url$1" 2>/dev/null
}

encode() {
    if [ -n "$1" ]; then printf '%s' "$1" | base64 | tr -d '\n'; else printf -- '-'; fi
}

# The real path of a word that names a file, also written as file:12:4.
real_path() {
    local path="$1"
    [ -e "$path" ] || path=$(printf '%s' "$path" | sed -E 's/(:[0-9]+){1,2}$//')
    [ -e "$path" ] || return 0
    realpath "$path" 2>/dev/null || (cd "$path" 2>/dev/null && pwd -P)
}

request() {
    local who=program word
    [ -t 1 ] && who=tty
    printf '%s %s\n' "$(encode "$(pwd -P)")" "$who"
    for word in "$@"; do
        printf '%s %s\n' "$(encode "$word")" "$(encode "$(real_path "$word")")"
    done
}

# Without a connection only opening works: the terminal passes it on (OSC 7777).
open_by_terminal() {
    local path type=file sequence
    path=$(real_path "${1:-.}")
    if [ -z "$path" ]; then
        echo "kite: '$1' does not exist" >&2
        return 1
    fi
    [ -d "$path" ] && type=folder
    sequence=$(printf '\e]7777;open;%s;%s\a' "$type" "$path")
    if [ -n "$KITE_BACKGROUND" ] || [ -t 1 ]; then
        printf '%s' "$sequence"
    elif ! { printf '%s' "$sequence" > /dev/tty; } 2>/dev/null; then
        echo "kite: Kite did not answer, so nothing was opened. Open the Kite app and try again." >&2
        return 2
    fi
    echo "kite: asked Kite to open $type $path" >&2
}

# In Termux, Kite may be asleep: bring it to the front first.
wake() {
    [ -n "$TERMUX_VERSION" ] || return 0
    am start -n com.kite.editor/com.foxdebug.acode.MainActivity >/dev/null 2>&1
}

run() {
    local answer status
    wake
    answer=$(request "$@" | ask /command text/plain)
    status=${answer##*$'\n'}
    answer=${answer%$'\n'*}
    case "$status" in
        200) printf '%s\n' "$answer" ;;
        401 | 403 | 405 | 422 | 500)
            printf '%s\n' "$answer" >&2
            return 1
            ;;
        *)
            case "${1:-.}" in
                run | problems | status | preview | help | -h | --help)
                    echo "kite: Kite did not answer. Open the Kite app and try again." >&2
                    return 2
                    ;;
            esac
            local word failed=0
            for word in "${@:-.}"; do open_by_terminal "$word" || failed=$?; done
            return $failed
            ;;
    esac
}

# Model Context Protocol over stdin and stdout: one JSON message per line.
mcp() {
    local line answer status id
    while IFS= read -r line || [ -n "$line" ]; do
        [ -n "${line//[[:space:]]/}" ] || continue
        answer=$(printf '%s' "$line" | ask /mcp application/json)
        status=${answer##*$'\n'}
        answer=${answer%$'\n'*}
        if [ "$status" = 200 ]; then
            printf '%s\n' "$answer"
        elif [ "$status" != 202 ]; then
            id=$(printf '%s' "$line" | sed -nE 's/^\{("jsonrpc": *"2\.0", *)?"id": *("[^"]*"|[0-9]+).*/\2/p; t; s/.*"id": *("[^"]*"|[0-9]+) *\}$/\1/p')
            [ -n "$id" ] || continue
            printf '{"jsonrpc":"2.0","id":%s,"error":{"code":-32000,"message":"Kite did not answer. Ask the user to open the Kite app."}}\n' "$id"
        fi
    done
}

# Adds Kite's tools to the settings of every coding agent found here.
connect() {
    if ! command -v node >/dev/null 2>&1; then
        echo "kite: install Node.js and an agent (Claude Code, Codex, …) first" >&2
        return 1
    fi
    node - "$@" <<'CONNECT'
const fs = require("node:fs");
const { join, dirname } = require("node:path");
const { homedir } = require("node:os");
const home = process.env.HOME || homedir();
const found = (bin) =>
	(process.env.PATH || "").split(":").some((dir) => fs.existsSync(join(dir, bin)));
const stdio = { command: "kite", args: ["mcp"] };

/** Agents that keep their tools in a JSON file: name, program, file, path to the list, entry. */
const JSON_AGENTS = [
	["Claude Code", "claude", ".claude.json", "mcpServers", { type: "stdio", ...stdio }],
	["Gemini CLI", "gemini", ".gemini/settings.json", "mcpServers", stdio],
	["Qwen Code", "qwen", ".qwen/settings.json", "mcpServers", stdio],
	["OpenCode", "opencode", ".config/opencode/opencode.json", "mcp", { type: "local", command: ["kite", "mcp"], enabled: true }],
	["GitHub Copilot CLI", "copilot", ".copilot/mcp-config.json", "mcpServers", { type: "local", ...stdio, tools: ["*"] }],
];

let count = 0;
for (const [name, bin, file, list, entry] of JSON_AGENTS) {
	if (found(bin)) report(name, () => addToJson(join(home, file), list, entry));
}
if (found("codex")) report("Codex CLI", () => addToToml(join(process.env.CODEX_HOME || join(home, ".codex"), "config.toml")));
if (!count) console.log("No coding agent is installed here yet.");

function report(name, add) {
	count++;
	try {
		console.log(`${name}: ${add() ? "can use Kite's tools now" : "was connected already"}`);
	} catch (error) {
		console.log(`${name}: could not be connected (${error.message})`);
	}
}

function addToJson(file, list, entry) {
	const text = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "{}";
	const settings = JSON.parse(text.trim() || "{}");
	if (settings[list]?.kite) return false;
	settings[list] = { ...settings[list], kite: entry };
	write(file, `${JSON.stringify(settings, null, 2)}\n`);
	return true;
}

function addToToml(file) {
	const text = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
	if (/^\s*\[mcp_servers\.kite\]/m.test(text)) return false;
	const gap = text && !text.endsWith("\n") ? "\n\n" : text ? "\n" : "";
	write(file, `${text}${gap}[mcp_servers.kite]\ncommand = "kite"\nargs = ["mcp"]\ntool_timeout_sec = 330\n`);
	return true;
}

/** Never leaves half a file: the agent may read it at the same time. */
function write(file, text) {
	fs.mkdirSync(dirname(file), { recursive: true });
	const mode = fs.existsSync(file) ? fs.statSync(file).mode & 0o777 : 0o600;
	const target = fs.existsSync(file) ? fs.realpathSync(file) : file;
	fs.writeFileSync(`${target}.kite-new`, text, { mode });
	fs.renameSync(`${target}.kite-new`, target);
}
CONNECT
}

case "${1:-}" in
    mcp) mcp ;;
    connect) shift; connect "$@" ;;
    *) run "$@" ;;
esac
