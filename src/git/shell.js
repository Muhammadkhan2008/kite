import * as alpine from "lib/alpine";

const MARK = "@@KITE_GIT";
/** One shell argument may hold 128 KB on Linux; base64 adds a third. */
export const MAX_INPUT = 90_000;
const MAX_OUTPUT = 4_000_000;

/**
 * Settings for every call: the phone's shared storage has no Unix owner or
 * mode bits, names stay readable, and nothing waits for a password. A folder
 * someone sent can name a program for git to start on every look at it.
 */
const GIT = [
	"git",
	"--literal-pathspecs",
	"-c safe.directory='*'",
	"-c core.quotePath=false",
	"-c core.fileMode=false",
	"-c core.fsmonitor=false",
	"-c color.ui=false",
	"-c core.editor=true",
].join(" ");

/** @param {string[]} args */
export function git(...args) {
	return `${GIT} ${args.map(alpine.quote).join(" ")}`;
}

/**
 * Runs commands one after the other in a folder. Output travels as base64,
 * so line endings, spaces and any bytes in names survive.
 * @param {string} folder path inside Alpine
 * @param {string[]} commands
 * @param {{input?: string}} [options] input: text the commands read on stdin
 * @returns {Promise<Array<{code: number, out: string, err: string}>>}
 */
export default async function shell(folder, commands, { input = "" } = {}) {
	const encoded = toBase64(input);
	if (encoded.length > MAX_INPUT * 1.4) {
		throw new Error("This is too much text for one step.");
	}
	const script = [
		`cd ${alpine.quote(folder)} || exit 97`,
		"command -v git >/dev/null || exit 96",
		"export GIT_TERMINAL_PROMPT=0 GIT_PAGER=cat LC_ALL=C.UTF-8",
		"export GIT_SSH_COMMAND='ssh -o BatchMode=yes -o ConnectTimeout=15'",
		"T=$(mktemp -d) || exit 95",
		`trap 'rm -rf "$T"' EXIT`,
		`printf %s ${alpine.quote(encoded)} | base64 -d > "$T/in"`,
		...commands.map((command) =>
			[
				`{ ${command}\n} >"$T/out" 2>"$T/err" <"$T/in"`,
				`echo "${MARK} $?"`,
				`head -c ${MAX_OUTPUT} "$T/out" | base64`,
				`echo "${MARK} err"`,
				`head -c 20000 "$T/err" | base64`,
			].join("\n"),
		),
		"exit 0",
	].join("\n");
	const { code, output } = await alpine.capture(script);
	if (code === 96) {
		throw Object.assign(new Error("Git is not installed yet."), {
			code: "git-missing",
		});
	}
	if (code === 97) {
		throw new Error(`Could not open ${folder}. Reconnect the folder.`);
	}
	const results = parse(output);
	if (results.length !== commands.length) {
		throw new Error(`The terminal ended early (exit code ${code}).`);
	}
	return results;
}

function parse(output) {
	const results = [];
	let target = null;
	for (const line of output.split("\n")) {
		if (line.startsWith(MARK)) {
			const word = line.slice(MARK.length).trim();
			if (word === "err") target = "err";
			else {
				results.push({ code: Number(word), out: "", err: "" });
				target = "out";
			}
		} else if (target && /^[A-Za-z0-9+/=]+$/.test(line)) {
			results[results.length - 1][target] += line;
		}
	}
	return results.map(({ code, out, err }) => ({
		code,
		out: fromBase64(out),
		err: fromBase64(err).trim(),
	}));
}

function toBase64(text) {
	const bytes = new TextEncoder().encode(text);
	let binary = "";
	for (let index = 0; index < bytes.length; index += 8192) {
		binary += String.fromCharCode(...bytes.subarray(index, index + 8192));
	}
	return btoa(binary);
}

function fromBase64(text) {
	const binary = atob(text);
	const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
	return new TextDecoder().decode(bytes);
}
