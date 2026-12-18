import fsOperation from "fileSystem";
import runInTerminal from "builtins/terminalRunner";
import openFile from "lib/openFile";
import platform from "lib/platform";
import Url from "utils/Url";
import { ensureFolders, resolvePath } from "./workspace";

const IGNORED = new Set([
	".git",
	"node_modules",
	".gradle",
	"build",
	"dist",
	".next",
	"__pycache__",
	".venv",
	"venv",
	"target",
]);
const MAX_READ = 80000;
const MAX_OUTPUT = 12000;
const MAX_LIST = 400;
const MAX_SEARCH_FILES = 400;
const TEXT_LIMIT_BYTES = 300000;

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
			"Search file contents in the workspace. Returns matching lines as path:line: text.",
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

async function readFileTool(args, { workspace }) {
	const { url, relative } = resolvePath(workspace, args.path);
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

async function writeFileTool(args, { workspace }) {
	const { url, relative, parts } = resolvePath(workspace, args.path);
	if (!parts.length) throw new Error("A file path is required");
	const content = String(args.content ?? "");
	await writeText(workspace, parts, url, content);
	return `Wrote ${relative} (${content.split("\n").length} lines)`;
}

async function editFileTool(args, { workspace }) {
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
	await writeText(workspace, parts, url, updated);
	const line = text.slice(0, text.indexOf(oldText)).split("\n").length;
	return `Edited ${relative} at line ${line}`;
}

async function deletePath(args, { workspace }) {
	const { url, relative, parts } = resolvePath(workspace, args.path);
	if (!parts.length) throw new Error("Refusing to delete the workspace root");
	const open = editorManager.getFile(url, "uri");
	if (open) open.remove(true);
	await fsOperation(url).delete();
	return `Deleted ${relative}`;
}

async function searchText(args, { workspace }) {
	const { url } = resolvePath(workspace, args.path);
	const query = String(args.query || "");
	const pattern = args.regex
		? new RegExp(query, "i")
		: new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
	const files = [];
	await collectFiles(url, "", files);
	const matches = [];
	for (const file of files) {
		if (matches.length >= 100) break;
		let text;
		try {
			text = await readText(file.url);
		} catch {
			continue;
		}
		if (text.length > TEXT_LIMIT_BYTES || text.includes("\0")) continue;
		text.split("\n").forEach((line, index) => {
			if (matches.length < 100 && pattern.test(line)) {
				matches.push(`${file.path}:${index + 1}: ${line.trim().slice(0, 200)}`);
			}
		});
	}
	return matches.length ? matches.join("\n") : "No matches";
}

async function collectFiles(url, prefix, files) {
	if (files.length >= MAX_SEARCH_FILES) return;
	for (const entry of await fsOperation(url).lsDir()) {
		if (files.length >= MAX_SEARCH_FILES) return;
		if (entry.isDirectory) {
			if (!IGNORED.has(entry.name) && !entry.name.startsWith(".")) {
				await collectFiles(entry.url, `${prefix}${entry.name}/`, files);
			}
		} else if (
			!/\.(png|jpe?g|gif|webp|ico|pdf|zip|jar|apk|so|woff2?|ttf|mp[34])$/i.test(
				entry.name,
			)
		) {
			files.push({ url: entry.url, path: `${prefix}${entry.name}` });
		}
	}
}

async function runCommand(args, { workspace, signal }) {
	if (!platform.localExecution || !globalThis.Executor) {
		throw new Error("The Alpine terminal is not available on this device");
	}
	const timeout = clamp(args.timeout ?? 120, 5, 600);
	const cwd = workspace.terminalPath || "/public";
	const note = workspace.terminalPath
		? ""
		: `(Workspace is not reachable from the terminal, ran in ${cwd})\n`;
	await ensureAlpine();
	const script = `cd ${quote(cwd)} 2>/dev/null || cd ~; timeout ${timeout} sh -c ${quote(args.command)} 2>&1; echo "__EXIT_CODE=$?"`;
	// The sandbox runs its arguments with exec inside proot, so the whole
	// script must reach it as one `sh -c` argument.
	const run = Executor.BackgroundExecutor.execute(
		`sh -c ${quote(script)}`,
		true,
	);
	const output = await abortable(run, signal).catch((error) => {
		throw new Error(
			`Terminal could not run the command: ${error?.message || error}`,
		);
	});
	const match = /__EXIT_CODE=(\d+)\s*$/.exec(output);
	let text = output.replace(/\n?__EXIT_CODE=\d+\s*$/, "");
	if (text.length > MAX_OUTPUT) {
		text = `… (${text.length - MAX_OUTPUT} chars cut)\n${text.slice(-MAX_OUTPUT)}`;
	}
	const code = match ? Number(match[1]) : "unknown";
	const timedOut = code === 124 ? " (timed out)" : "";
	return `${note}exit code: ${code}${timedOut}\n${text || "(no output)"}`;
}

async function startInTerminal(args, { workspace }) {
	const terminal = await runInTerminal(args.command, {
		name: args.name || "agent",
		cwd: workspace.terminalPath,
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

async function readText(url) {
	const open = editorManager.getFile(url, "uri");
	if (open?.type === "editor" && open.session) {
		return open.session.doc.toString();
	}
	return fsOperation(url).readFile("utf8");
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

function abortable(promise, signal) {
	if (!signal) return promise;
	return new Promise((resolve, reject) => {
		const onAbort = () =>
			reject(Object.assign(new Error("Stopped"), { name: "AbortError" }));
		if (signal.aborted) return onAbort();
		signal.addEventListener("abort", onAbort, { once: true });
		promise
			.then(resolve, reject)
			.finally(() => signal.removeEventListener("abort", onAbort));
	});
}

async function ensureAlpine() {
	if (!globalThis.Terminal?.isInstalled || (await Terminal.isInstalled()))
		return;
	const { default: terminalManager } = await import(
		"components/terminal/terminalManager"
	);
	const result = await terminalManager.checkAndInstallTerminal();
	if (!result.success) {
		throw new Error(result.error || "Alpine terminal is not installed");
	}
}

function quote(value) {
	return `'${String(value).replaceAll("'", `'"'"'`)}'`;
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
