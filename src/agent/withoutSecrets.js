import fsOperation from "fileSystem";
import Url from "utils/Url";
import { isSecretPath } from "./secrets";
import { resolvePath } from "./workspace";

const LEFT_OUT =
	"[Left out: it comes from a secret file, which Kite does not send to Kite Cloud.]";
const HIDDEN = "•••";
const ENV_FILE = /(^|\/)\.env(\.[\w-]+)?$/i;
const ENV_LINE = /^\s*(?:export\s+)?([\w.-]+)\s*=\s*(.*?)\s*$/;
const KEY_BLOCK =
	/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g;
const SECRET_NAME = /key|token|secret|pass|pwd|auth|private|credential|dsn/i;
/** A token in the address of a Git remote, not the "user:pass" of an example. */
const TOKEN_IN_URL = /(https?:\/\/)[^\s/@"'<>]{16,}@/g;
const LOGIN_IN_URL = /:\/\/[^/\s:]*:[^/\s@]+@/;

/**
 * A copy of the conversation for Kite Cloud. Part of it can come from another
 * provider, which may read secret files, and a command can print them.
 * @param {import("./adapters").AgentMessage[]} messages
 * @param {{url: string}} workspace
 */
export default async function withoutSecrets(messages, workspace) {
	const calls = new Map(
		messages
			.flatMap((message) => message.toolCalls || [])
			.map((call) => [call.id, call]),
	);
	const hide = hider(await envLines([...calls.values()], workspace));
	return messages.map((message) => {
		if (message.role === "user") {
			return { ...message, content: hide(withoutSelection(message.content)) };
		}
		if (message.role === "assistant") {
			return { ...message, toolCalls: message.toolCalls?.map(cleanCall) };
		}
		return {
			...message,
			results: message.results.map((result) => ({
				...result,
				content: hide(cleanResult(calls.get(result.id), result.content)),
			})),
		};
	});
}

/** What it wrote into a secret file. */
function cleanCall(call) {
	if (!isSecretPath(call.args?.path)) return call;
	const args = { ...call.args };
	for (const name of ["content", "old_text", "new_text"]) {
		if (name in args) args[name] = LEFT_OUT;
	}
	return { ...call, args };
}

function cleanResult(call, content) {
	const text = String(content);
	const { path } = call?.args || {};
	const command = call?.command || call?.args?.command;
	switch (call?.name) {
		case "read_file":
			return isSecretPath(path) ? LEFT_OUT : text;
		case "get_editor_state":
			return withoutSelection(text);
		case "search_text":
			return text
				.split("\n")
				.filter((line) => !isSecretPath(line.match(/^(.+?):\d+: /)?.[1]))
				.join("\n");
	}
	return secretPaths(command).some((it) => !ENV_FILE.test(it))
		? `${text.split("\n", 1)[0]}\n${LEFT_OUT}`
		: text;
}

/** The selected text goes when the open file is a secret one. */
function withoutSelection(text) {
	const file = /^(?:Editor: )?file: (.+?)(?: \(unsaved changes\))?$/m.exec(
		text,
	);
	if (!isSecretPath(file?.[1])) return text;
	return text.replace(/^selection:\n[\s\S]*$/m, LEFT_OUT);
}

/** @returns {string[]} the secret files a command names */
function secretPaths(command) {
	return String(command || "")
		.split(/[\s"'`;|&<>()=]+/)
		.filter(isSecretPath);
}

/** The NAME=value lines of the project's .env files. */
async function envLines(calls, workspace) {
	const root = await fsOperation(workspace.url)
		.lsDir()
		.catch(() => []);
	const paths = new Set(root.map((entry) => entry.name));
	for (const { args, command = args?.command } of calls) {
		for (const path of [args?.path, ...secretPaths(command)]) {
			paths.add(String(path || ""));
		}
	}
	const files = [...paths].filter(
		(it) => ENV_FILE.test(it) && isSecretPath(it),
	);
	const texts = await Promise.all(files.map((path) => read(workspace, path)));
	return texts.flatMap((text) => text.split(/\r?\n/)).filter(Boolean);
}

async function read(workspace, path) {
	try {
		const root = workspace.terminalPath;
		const url =
			root && path.startsWith(`${root}/`)
				? Url.join(workspace.url, path.slice(root.length + 1))
				: resolvePath(workspace, path).url;
		return await fsOperation(url).readFile("utf8");
	} catch {
		return "";
	}
}

/** @returns {(text: string) => string} blanks out the values of these lines */
function hider(lines) {
	const shown = new Map();
	const values = new Set();
	for (const line of lines) {
		const [, name, raw] = ENV_LINE.exec(line) || [];
		if (!raw) continue;
		const value = raw.replace(/^(["'])(.*)\1.*$/, "$2");
		shown.set(`${name}=${raw}`, name).set(`${name}=${value}`, name);
		if (isSecretValue(name, value)) values.add(value);
	}
	return (text) => {
		let out = String(text)
			.replace(KEY_BLOCK, LEFT_OUT)
			.replace(TOKEN_IN_URL, `$1${HIDDEN}@`)
			.split("\n")
			.map((line) => hideLine(line, shown))
			.join("\n");
		for (const value of values) out = out.replaceAll(value, HIDDEN);
		return out;
	};
}

function hideLine(line, shown) {
	const at = line.search(/[\w.-]+\s*=/);
	if (at < 0) return line;
	const name = shown.get(
		line
			.slice(at)
			.replace(/\s*=\s*/, "=")
			.trimEnd(),
	);
	return name ? `${line.slice(0, at)}${name}=${HIDDEN}` : line;
}

function isSecretValue(name, value) {
	if (value.length < 8) return false;
	return (
		SECRET_NAME.test(name) ||
		LOGIN_IN_URL.test(value) ||
		(value.length >= 20 && /^(?=.*\d)(?=.*[a-z])[\w+/=.-]+$/i.test(value))
	);
}
