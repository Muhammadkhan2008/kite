import fsOperation from "fileSystem";
import pathsOf from "./readPaths";
import { ENV_FILE, isSecretPath } from "./secrets";
import secretsInCommand, { inProject } from "./secretsInCommand";
import { resolvePath } from "./workspace";

const LEFT_OUT =
	"[Left out: it comes from a secret file, which Kite does not send to Kite Cloud.]";
const WRITTEN =
	"[It was written as you gave it. Kite only hides it from Kite Cloud afterwards, because it is a secret file.]";
const HIDDEN = "•••";
const ENV_LINE = /^\s*(?:export\s+)?([\w.-]+)\s*=\s*(.*?)\s*$/;
/** The same as a command prints it, also with the file and line before it. */
const PRINTED_LINE =
	/^((?:\S*:\d+[:-])?[ \t]*(?:export +)?[A-Za-z_][\w.-]*[ \t]*=)(?!=).*$/gm;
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
	const root = workspace.terminalPath || workspace.vm?.folder || null;
	const hide = hider(await envLines([...calls.values()], workspace, root));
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
				content: hide(cleanResult(calls.get(result.id), result.content, root)),
			})),
		};
	});
}

/**
 * What it wrote into a secret file. The model has to see that it did write
 * something: without a trace of it, it writes the file again and again.
 */
function cleanCall(call) {
	const { path } = call.args || {};
	if (!isSecretPath(path)) return call;
	const args = { ...call.args };
	for (const name of ["content", "old_text", "new_text"]) {
		if (name in args) args[name] = written(path, String(args[name]));
	}
	return { ...call, args };
}

function written(path, text) {
	if (!ENV_FILE.test(path)) return WRITTEN;
	return text
		.split("\n")
		.map((line) => {
			const [, name] = ENV_LINE.exec(line) || [];
			if (name) return `${name}=${HIDDEN}`;
			return !line.trim() || /^\s*#/.test(line) ? line : HIDDEN;
		})
		.join("\n");
}

function cleanResult(call, content, root) {
	const text = String(content);
	switch (call?.name) {
		case "read_file":
			return pathsOf(call.args).some(isSecretPath) ? LEFT_OUT : text;
		case "get_editor_state":
			return withoutSelection(text);
		case "search_text":
			return text
				.split("\n")
				.filter((line) => !isSecretPath(line.match(/^(.+?):\d+: /)?.[1]))
				.join("\n");
	}
	const command = call?.command || call?.args?.command;
	const { envFiles, hasOther } = secretsInCommand(command, root);
	if (hasOther) return `${text.split("\n", 1)[0]}\n${LEFT_OUT}`;
	return withoutSecretDiffs(
		envFiles.length ? text.replace(PRINTED_LINE, `$1${HIDDEN}`) : text,
	);
}

/** Git shows what a secret file was before, which nobody can look up. */
function withoutSecretDiffs(text) {
	return text
		.split(/^(?=diff --git )/m)
		.map((part) => {
			const [head] = part.split("\n", 1);
			const isSecret =
				head.startsWith("diff --git ") &&
				head.split(/[\s"]+/).some(isSecretPath);
			return isSecret ? `${head}\n${LEFT_OUT}\n` : part;
		})
		.join("");
}

/** The selected text goes when the open file is a secret one. */
function withoutSelection(text) {
	const file = /^(?:Editor: )?file: (.+?)(?: \(unsaved changes\))?$/m.exec(
		text,
	);
	if (!isSecretPath(file?.[1])) return text;
	return text.replace(/^selection:\n[\s\S]*$/m, LEFT_OUT);
}

/** The NAME=value lines of the project's .env files. */
async function envLines(calls, workspace, root) {
	const entries = await fsOperation(workspace.url)
		.lsDir()
		.catch(() => []);
	const paths = new Set(entries.map((entry) => entry.name));
	for (const { args, command = args?.command } of calls) {
		for (const named of pathsOf(args)) {
			const path = inProject("", named, root);
			if (path) paths.add(path);
		}
		for (const file of secretsInCommand(command, root).envFiles) {
			paths.add(file);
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
		return await fsOperation(resolvePath(workspace, path).url).readFile("utf8");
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
