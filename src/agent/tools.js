import fsOperation from "fileSystem";
import runInTerminal from "builtins/terminalRunner";
import * as alpine from "lib/alpine";
import openFile from "lib/openFile";
import platform from "lib/platform";
import Url from "utils/Url";
import planTool from "./planTool";
import searchText, { IGNORED } from "./search";
import { isSecretPath, secretRefusal } from "./secrets";
import serverTools from "./serverTools";
import webTools from "./webTools";
import { ensureFolders, readText, resolvePath } from "./workspace";

const MAX_READ = 80000;
const MAX_OUTPUT = 12000;
const MAX_LIST = 400;

/**
 * @typedef {object} AgentTool
 * @property {string} name
 * @property {string} description
 * @property {object} parameters JSON schema of the arguments
 * @property {"read"|"edit"|"command"} risk which permission rule applies
 * @property {(args: object, ctx: ToolContext) => Promise<string>} run
 * @property {(args: object) => string} title short label for the UI
 */

/**
 * @typedef {object} ToolContext
 * @property {{url: string, name: string, terminalPath: string|null}} workspace
 * @property {AbortSignal} signal
 */

/** @type {AgentTool[]} */
const tools = [
	{
		name: "list_files",
		description:
			"List files and folders in the workspace. Folders end with '/'. Skips node_modules, .git and build outputs.",
		risk: "read",
		parameters: object({
			path: str("Folder relative to the workspace root. Default '.'"),
			depth: num("How many levels deep to list, 1-4. Default 2"),
		}),
		title: (args) => `List ${args.path || "."}`,
		run: listFiles,
	},
	{
		name: "read_file",
		description:
			"Read a text file. Returns the content with line numbers. Use start_line/end_line for big files.",
		risk: "read",
		parameters: object(
			{
				path: str("File path relative to the workspace root"),
				start_line: num("First line to return (1-based)"),
				end_line: num("Last line to return"),
			},
			["path"],
		),
		title: (args) => `Read ${args.path}`,
		run: readFileTool,
	},
	{
		name: "write_file",
		description:
			"Create a file or replace its whole content. Missing folders are created. The file is opened in the editor.",
		risk: "edit",
		parameters: object(
			{
				path: str("File path relative to the workspace root"),
				content: str("The complete file content"),
			},
			["path", "content"],
		),
		title: (args) => `Write ${args.path}`,
		run: writeFileTool,
	},
	{
		name: "edit_file",
		description:
			"Replace one exact snippet in a file. old_text must match exactly once, including whitespace. Prefer this over write_file for small changes.",
		risk: "edit",
		parameters: object(
			{
				path: str("File path relative to the workspace root"),
				old_text: str("Exact text to find; must occur exactly once"),
				new_text: str("Replacement text"),
			},
			["path", "old_text", "new_text"],
		),
		title: (args) => `Edit ${args.path}`,
		run: editFileTool,
	},
	{
		name: "delete_path",
		description: "Delete a file or folder (recursively).",
		risk: "command",
		parameters: object({ path: str("Path relative to the workspace root") }, [
			"path",
		]),
		title: (args) => `Delete ${args.path}`,
		run: deletePath,
	},
	{
		name: "search_text",
		description:
			"Search file contents in the workspace. Returns matching lines as path:line: text, then how many files were searched. If the result says the search was incomplete, search again in a smaller folder with path.",
		risk: "read",
		parameters: object(
			{
				query: str("Text or regular expression to find"),
				path: str("Folder to search. Default '.'"),
				regex: bool("Treat query as a regular expression"),
			},
			["query"],
		),
		title: (args) => `Search "${args.query}"`,
		run: searchText,
	},
	{
		name: "run_command",
		description:
			"Run a shell command in Alpine Linux (proot) inside the workspace folder and return its output and exit code. Use for builds, tests, git, package installs (apk add, npm install, pip install). Not for servers or anything that never exits: use start_in_terminal for those.",
		risk: "command",
		parameters: object(
			{
				command: str("Shell command, run with sh -c"),
				timeout: num("Seconds before it is stopped, 5-600. Default 120"),
			},
			["command"],
		),
		title: (args) => `$ ${args.command}`,
		run: runCommand,
	},
	{
		name: "start_in_terminal",
		description:
			"Start a long-running or interactive command (dev server, REPL, watcher) in a new visible terminal tab. Returns immediately.",
		risk: "command",
		parameters: object(
			{
				command: str("Shell command to type into the terminal"),
				name: str("Terminal tab name"),
			},
			["command"],
		),
		title: (args) => `Terminal: ${args.command}`,
		run: startInTerminal,
	},
	{
		name: "open_file",
		description: "Open a file in the editor so the user can see it.",
		risk: "read",
		parameters: object(
			{
				path: str("File path relative to the workspace root"),
				line: num("Line to scroll to"),
			},
			["path"],
		),
		title: (args) => `Open ${args.path}`,
		run: openFileTool,
	},
	{
		name: "get_editor_state",
		description:
			"Get the file the user is looking at, the cursor line and the selected text.",
		risk: "read",
		parameters: object({}),
		title: () => "Check editor",
		run: getEditorState,
	},
	...serverTools,
	...webTools,
	planTool,
];

export default tools;

export function getTool(name) {
	return tools.find((tool) => tool.name === name);
}

async function listFiles(args, { workspace }) {
	const depth = clamp(args.depth ?? 2, 1, 4);
	const { url, relative } = resolvePath(workspace, args.path);
	const lines = [];
	await walk(url, relative === "." ? "" : `${relative}/`, depth, lines);
	if (!lines.length) return `${relative} is empty`;
	const suffix = lines.length >= MAX_LIST ? "\n… (truncated)" : "";
	return lines.join("\n") + suffix;
}

async function walk(url, prefix, depth, lines) {
	const entries = await fsOperation(url).lsDir();
	entries.sort((a, b) =>
		a.isDirectory === b.isDirectory
			? a.name.localeCompare(b.name)
			: a.isDirectory
				? -1
				: 1,
	);
	for (const entry of entries) {
		if (lines.length >= MAX_LIST) return;
		if (entry.isDirectory) {
			lines.push(`${prefix}${entry.name}/`);
			if (depth > 1 && !IGNORED.has(entry.name)) {
				await walk(entry.url, `${prefix}${entry.name}/`, depth - 1, lines);
			}
		} else {
			lines.push(`${prefix}${entry.name}`);
		}
	}
}

async function readFileTool(args, { workspace, privateFiles }) {
	const { url, relative } = resolvePath(workspace, args.path);
	if (privateFiles && isSecretPath(relative))
		throw new Error(secretRefusal(relative));
	const text = await readText(url);
	const all = text.split("\n");
	const start = clamp(args.start_line ?? 1, 1, all.length);
	const end = clamp(args.end_line ?? all.length, start, all.length);
	let body = all
		.slice(start - 1, end)
		.map((line, index) => `${start + index}\t${line}`)
		.join("\n");
	if (body.length > MAX_READ) {
		body = `${body.slice(0, MAX_READ)}\n… (truncated, read a smaller line range)`;
	}
	return `${relative} (${all.length} lines)\n${body}`;
}

async function writeFileTool(args, { workspace, changes }) {
	const { url, relative, parts } = resolvePath(workspace, args.path);
	if (!parts.length) throw new Error("A file path is required");
	const content = String(args.content ?? "");
	changes?.record(url, relative, await currentText(url));
	await writeText(workspace, parts, url, content);
	changes?.wrote(url, content);
	return `Wrote ${relative} (${content.split("\n").length} lines)`;
}

async function editFileTool(args, { workspace, changes }) {
	const { url, relative, parts } = resolvePath(workspace, args.path);
	const text = await readText(url);
	const oldText = String(args.old_text ?? "");
	if (!oldText) throw new Error("old_text is empty");
	const count = text.split(oldText).length - 1;
	if (count === 0) {
		throw new Error(
			`old_text was not found in ${relative}. Read the file again and copy the text exactly.`,
		);
	}
	if (count > 1) {
		throw new Error(
			`old_text matches ${count} places in ${relative}. Include more surrounding lines.`,
		);
	}
	const updated = text.replace(oldText, () => String(args.new_text ?? ""));
	changes?.record(url, relative, text);
	await writeText(workspace, parts, url, updated);
	changes?.wrote(url, updated);
	const line = text.slice(0, text.indexOf(oldText)).split("\n").length;
	return `Edited ${relative} at line ${line}`;
}

async function deletePath(args, { workspace, changes }) {
	const { url, relative, parts } = resolvePath(workspace, args.path);
	if (!parts.length) throw new Error("Refusing to delete the workspace root");
	if (changes) {
		const folder = !!(
			await fsOperation(url)
				.stat()
				.catch(() => null)
		)?.isDirectory;
		changes.record(url, relative, folder ? null : await currentText(url), {
			folder,
		});
	}
	const open = editorManager.getFile(url, "uri");
	if (open) open.remove(true);
	await fsOperation(url).delete();
	changes?.wrote(url, null);
	return `Deleted ${relative}`;
}

/**
 * Runs a command in the project folder. Refuses to run anywhere else: a
 * missing or unreachable folder is an error, never a silent fallback.
 */
async function runCommand(args, { workspace, signal }) {
	if (!platform.localExecution || !globalThis.Executor) {
		throw new Error("The Alpine terminal is not available on this device");
	}
	const cwd = workspace.terminalPath;
	if (!cwd) {
		throw new Error(
			`Nothing was run: the project "${workspace.name}" is not reachable from the terminal (opened with the Android folder picker or over a network). Open it from phone storage, then try again.`,
		);
	}
	const timeout = clamp(args.timeout ?? 120, 5, 600);
	await alpine.ensureAlpine();
	if (signal?.aborted) throw stoppedError();
	const script = `cd ${alpine.quote(cwd)} || { echo __KITE_CWD_FAILED; exit 97; }\ntimeout ${timeout} sh -c ${alpine.quote(args.command)} 2>&1`;
	let output = "";
	const proc = await alpine.start(script, (text) => {
		output += text;
		if (output.length > MAX_OUTPUT * 4) output = output.slice(-MAX_OUTPUT * 2);
	});
	const code = await untilExit(proc, signal, args.command);
	// `kite <path>` in the command: report what the editor actually did.
	const opened = (await Promise.all(proc.opened)).map(
		(result) => `Kite: ${result.message}`,
	);
	if (code === 97 && output.includes("__KITE_CWD_FAILED")) {
		throw new Error(
			`Nothing was run: could not enter ${cwd}. The folder may have been moved or storage access was removed. Reconnect the folder, then try again.`,
		);
	}
	let text = output.trimEnd();
	if (text.length > MAX_OUTPUT) {
		text = `… (${text.length - MAX_OUTPUT} chars cut)\n${text.slice(-MAX_OUTPUT)}`;
	}
	const timedOut = code === 124 ? " (timed out)" : "";
	const opens = opened.length ? `\n${opened.join("\n")}` : "";
	return `exit code: ${code}${timedOut} (in ${cwd})\n${text || "(no output)"}${opens}`;
}

/**
 * Waits for the process. On Stop it ends the process and waits for the exit;
 * when the exit cannot be confirmed the error says so (`unconfirmed`).
 */
async function untilExit(proc, signal, label) {
	if (!signal) return proc.done;
	let onAbort;
	const aborted = new Promise((resolve) => {
		onAbort = resolve;
		if (signal.aborted) resolve();
		else signal.addEventListener("abort", onAbort, { once: true });
	});
	const winner = await Promise.race([
		proc.done.then((code) => ({ code })),
		aborted.then(() => null),
	]);
	signal.removeEventListener("abort", onAbort);
	if (winner) return winner.code;
	const sent = await alpine.stop(proc.id);
	const exited = await Promise.race([
		proc.done.then(() => true),
		new Promise((resolve) => setTimeout(resolve, 3000, false)),
	]);
	if (sent && exited) throw stoppedError();
	throw Object.assign(stoppedError(), {
		unconfirmed: true,
		message: `Could not confirm that "${label}" stopped.`,
	});
}

/**
 * The project folder inside Alpine, checked to exist before anything is
 * typed into a terminal. Throws when it is missing or unreachable.
 */
async function checkedFolder(workspace) {
	const cwd = workspace.terminalPath;
	if (!cwd) {
		throw new Error(
			`Nothing was started: "${workspace.name}" is not reachable from the terminal.`,
		);
	}
	if (globalThis.Executor) {
		const { output } = await alpine.capture(
			`[ -d ${alpine.quote(cwd)} ] && echo __KITE_DIR_OK`,
		);
		if (!output.includes("__KITE_DIR_OK")) {
			throw new Error(
				`Nothing was started: ${cwd} does not exist or cannot be opened. Reconnect the folder, then try again.`,
			);
		}
	}
	return cwd;
}

function stoppedError() {
	return Object.assign(new Error("Stopped"), { name: "AbortError" });
}

async function startInTerminal(args, { workspace }) {
	const cwd = await checkedFolder(workspace);
	const terminal = await runInTerminal(args.command, {
		name: args.name || "agent",
		cwd,
	});
	if (!terminal) throw new Error("Could not open a terminal");
	return `Started in terminal tab "${args.name || "agent"}". Its output is shown to the user, not returned here.`;
}

async function openFileTool(args, { workspace }) {
	const { url, relative } = resolvePath(workspace, args.path);
	await openFile(url, { render: true });
	if (args.line) {
		const view = editorManager.editor;
		const line = view.state.doc.line(clamp(args.line, 1, view.state.doc.lines));
		view.dispatch({ selection: { anchor: line.from }, scrollIntoView: true });
	}
	return `Opened ${relative}`;
}

async function getEditorState(_, { workspace }) {
	const file = editorManager.activeFile;
	if (!file || file.type !== "editor") return "No file is open in the editor";
	const view = editorManager.editor;
	const { from, to, head } = view.state.selection.main;
	const location = file.uri?.startsWith(workspace.url)
		? file.uri.slice(workspace.url.length + 1)
		: file.uri || file.filename;
	return [
		`file: ${location}${file.isUnsaved ? " (unsaved changes)" : ""}`,
		`cursor line: ${view.state.doc.lineAt(head).number}`,
		from !== to
			? `selection:\n${view.state.sliceDoc(from, to)}`
			: "no selection",
	].join("\n");
}

async function writeText(workspace, parts, url, content) {
	const open = editorManager.getFile(url, "uri");
	if (open?.type === "editor") {
		open.makeActive();
		const view = editorManager.editor;
		view.dispatch({
			changes: { from: 0, to: view.state.doc.length, insert: content },
		});
		await open.save();
		return;
	}
	const folderUrl = await ensureFolders(workspace, parts.slice(0, -1));
	const name = parts[parts.length - 1];
	const fs = fsOperation(Url.join(folderUrl, name));
	if (await fs.exists()) await fs.writeFile(content);
	else await fsOperation(folderUrl).createFile(name, content);
	await openFile(Url.join(folderUrl, name), { render: true });
}

/** The file's text now (editor buffer first), or null if it does not exist. */
async function currentText(url) {
	if (editorManager.getFile(url, "uri")?.type === "editor")
		return readText(url);
	if (!(await fsOperation(url).exists())) return null;
	return readText(url);
}

/**
 * How Undo reads and restores files of one project.
 * @param {{url: string}} workspace
 */
export function undoIo(workspace) {
	return {
		read: currentText,
		write: (file, text) =>
			writeText(workspace, file.path.split("/"), file.url, text),
		async remove(file) {
			const open = editorManager.getFile(file.url, "uri");
			if (open) open.remove(true);
			if (await fsOperation(file.url).exists()) {
				await fsOperation(file.url).delete();
			}
		},
	};
}

function clamp(value, min, max) {
	const number = Number(value);
	if (!Number.isFinite(number)) return min;
	return Math.min(max, Math.max(min, Math.round(number)));
}

function object(properties, required = []) {
	return { type: "object", properties, required };
}

function str(description) {
	return { type: "string", description };
}

function num(description) {
	return { type: "number", description };
}

function bool(description) {
	return { type: "boolean", description };
}
