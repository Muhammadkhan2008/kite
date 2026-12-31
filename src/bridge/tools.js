import servers from "runPanel/servers";
import riskyCommand from "agent/riskyCommand";
import serverTools from "agent/serverTools";
import webTools from "agent/webTools";
import { projectFolder, toTerminalPath } from "agent/workspace";
import runInTerminal from "builtins/terminalRunner";
import confirm from "dialogs/confirm";
import checkFile from "lib/checkFile";
import { problemLines, problemReport } from "lib/fileProblems";
import { addedFolder } from "lib/openFolder";
import previewProblems from "preview/problems";
import Url from "utils/Url";
import { absolute, locate, openFile, openFolder } from "./places";
import previewFile from "./previewFile";
import userTools, { connectedNames } from "./userTools";

const text = (description) => ({ type: "string", description });
const number = (description) => ({ type: "number", description });
const FOLDER = text("Absolute path of the project folder it runs in");

/** Set once the user allowed every command of the connected app for now. */
let trusted = false;

/**
 * `changes` marks tools that run something: agents ask their user before using
 * those.
 * @typedef {{name: string, description: string, input: object, required?: string[], changes?: boolean, run: (args: object, caller: "inside"|"outside") => Promise<string|{text: string, images: string[]}>}} BridgeTool
 */

/**
 * What an agent in a terminal can do in Kite.
 * @type {BridgeTool[]}
 */
export default [
	{
		name: "open_file",
		description:
			"Open a file in Kite's editor so the user sees it, at a line when you give one. Use it for files you created or changed and want to show.",
		input: {
			path: text("Absolute file path"),
			line: number("Line to go to, from 1"),
			column: number("Column to go to, from 1"),
		},
		required: ["path"],
		async run({ path, line, column }) {
			const place = await locate(absolute(path));
			if (place.isFolder) return openFolder(place);
			return openFile(place, Number(line) || 0, Number(column) || 0);
		},
	},
	{
		name: "open_folder",
		description:
			"Open a folder or a project you just made in Kite's file explorer and make it the current project.",
		input: {
			path: text("Absolute folder path"),
			show: { type: "boolean", description: "Bring the explorer to the front" },
		},
		required: ["path"],
		async run({ path, show }) {
			const place = await locate(absolute(path));
			if (!place.isFolder) return openFile(place);
			return openFolder(place, show === true);
		},
	},
	{
		name: "get_editor_state",
		description:
			'What the user sees in Kite, so what they mean by "here", "this file" or "this project": the current project, folders, files (with unsaved ones marked), the file on screen, the cursor and the selected text, running servers and connected services.',
		input: {},
		run: async () => editorState(),
	},
	{
		name: "get_problems",
		description:
			"Errors Kite knows about: from language servers in open files, and JavaScript errors and missing files the running preview reported. With path it opens that file and checks its current text.",
		input: { path: text("Absolute path of a file to check") },
		run: problems,
	},
	{
		name: "run_in_terminal",
		description:
			"Run a command in a new terminal tab of Kite that the user can see and type in. For dev servers use start_server. The output is shown to the user, not returned.",
		input: {
			command: text("Shell command"),
			folder: FOLDER,
			name: text("Tab name"),
		},
		required: ["command", "folder"],
		changes: true,
		run: runCommand,
	},
	...serverTools.map((tool) => ({
		name: tool.name,
		description: tool.description,
		input: { ...tool.parameters.properties, folder: FOLDER },
		required: [...(tool.parameters.required || []), "folder"],
		changes: tool.risk === "command",
		async run(args, caller) {
			const workspace = await workspaceIn(args.folder);
			if (tool.name === "start_server" && args.command) {
				await allow(args.command, workspace.terminalPath, caller);
			}
			return tool.run(args, { workspace });
		},
	})),
	...webTools
		.filter((tool) => tool.name === "preview_page")
		.map((tool) => ({
			name: tool.name,
			description: `${tool.description} A page or game without a server: give the path of its HTML file or folder.`,
			input: {
				...tool.parameters.properties,
				url: text("Page URL, or the absolute path of an HTML file or folder"),
			},
			required: tool.parameters.required,
			async run(args) {
				const url = /^\//.test(args.url)
					? await previewFile(absolute(args.url))
					: args.url;
				return tool.run({ ...args, url }, {});
			},
		})),
	...userTools,
];

async function runCommand({ command, folder, name }, caller) {
	const { terminalPath } = await workspaceIn(folder);
	await allow(command, terminalPath, caller);
	const tab = String(name || "agent").slice(0, 40);
	const terminal = await runInTerminal(String(command), {
		name: tab,
		cwd: terminalPath,
	});
	if (!terminal) throw new Error("Kite could not open a terminal.");
	return `Running in Kite's terminal tab "${tab}".`;
}

/**
 * Programs in Kite's own terminal can run commands anyway; only dangerous
 * ones are asked about. Another app is asked about every time.
 */
async function allow(command, folder, caller) {
	const risk = riskyCommand(command, folder);
	if (!risk && (caller === "inside" || trusted)) return;
	const from =
		caller === "inside" ? "An agent in the terminal" : "The connected app";
	const answer = await confirm(
		`${from} wants to run a command`,
		`${command}\n\nFolder: ${folder}${risk ? `\n\n${risk}` : ""}`,
		false,
		risk
			? { returnState: true }
			: { returnState: true, checkboxText: "Allow all until Kite closes" },
	);
	if (!answer.confirmed) {
		throw new Error("The user did not allow this command. Do not retry it.");
	}
	if (answer.checked) trusted = true;
}

async function workspaceIn(folder) {
	const { url, name, path, isFolder } = await locate(absolute(folder));
	if (!isFolder) throw new Error(`${path} is not a folder`);
	return { url, name, terminalPath: path };
}

function editorState() {
	const { files, activeFile, editor } = editorManager;
	const pathOf = (url) => toTerminalPath(url) || Url.hidePassword(url);
	const project = projectFolder()?.url;
	const lines = [
		...(project ? [`Current project ("here"): ${pathOf(project)}`] : []),
		"Folders in the explorer:",
	];
	for (const { url } of addedFolder) lines.push(`- ${pathOf(url)}`);
	if (!addedFolder.length) lines.push("- none");
	lines.push("Open files:");
	const editors = files.filter((file) => file.type === "editor");
	for (const file of editors) {
		const marks = [
			file === activeFile && "on screen",
			file.isUnsaved && "unsaved changes",
		].filter(Boolean);
		const name = file.uri
			? pathOf(file.uri)
			: `${file.filename} (not saved yet)`;
		lines.push(`- ${name}${marks.length ? ` (${marks.join(", ")})` : ""}`);
	}
	if (!editors.length) lines.push("- none");
	if (activeFile?.type === "editor" && editor?.state) {
		const { from, to, head } = editor.state.selection.main;
		lines.push(`Cursor: line ${editor.state.doc.lineAt(head).number}`);
		if (from !== to) {
			lines.push(`Selected text:\n${editor.state.sliceDoc(from, to)}`);
		}
	}
	for (const server of servers.list()) {
		if (server.status !== "ready") continue;
		lines.push(`Server: ${server.url} (${server.project})`);
	}
	const connected = connectedNames();
	if (connected.length) {
		lines.push(`Connected services (list_connectors): ${connected.join(", ")}`);
	}
	return lines.join("\n");
}

async function problems({ path }) {
	if (path) {
		const place = await locate(absolute(path));
		if (place.isFolder) throw new Error(`${place.path} is a folder`);
		return checkFile(place.url, place.path);
	}
	const lines = [];
	for (const file of editorManager.files) {
		if (file.type !== "editor") continue;
		const name = toTerminalPath(file.uri) || file.filename;
		lines.push(...problemLines(file, name));
	}
	for (const { root, path, line, column, message } of previewProblems.list) {
		const folder = toTerminalPath(root) || root;
		const place = line ? `:${line}:${column}` : "";
		lines.push(`${folder}/${path}${place} error in the preview: ${message}`);
	}
	return problemReport(
		lines,
		lines.length ? "" : "No problems in the open files or the preview.",
	);
}
