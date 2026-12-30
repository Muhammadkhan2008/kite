import fsOperation from "fileSystem";
import { addedFolder } from "lib/openFolder";
import toTerminalPath from "utils/terminalPath";
import Url from "utils/Url";

export { toTerminalPath };

const PROJECT_KEY = "kite.project";
const FOLDER_EVENTS = ["add-folder", "remove-folder"];
const listeners = new Set();
let filesDir = null;

const PUBLIC = "public";
/** Models also write "/index.html" for a file of the workspace. */
const SYSTEM_FOLDER =
	/^(~|\/(boot|dev|etc|home|mnt|opt|proc|root|run|sdcard|srv|storage|sys|tmp|usr|var))(\/|$)/;

/**
 * The project the agent, CLIs and runners work in. The user's pick wins. A
 * picked folder that was closed is never swapped for another one: it stays
 * selected and missing (see missingProject) until the user picks again.
 * Before any pick (first launch) it is the folder of the active file, then
 * the first open folder.
 * @returns {{url: string, title?: string}|null}
 */
export function projectFolder() {
	const saved = localStorage.getItem(PROJECT_KEY);
	if (saved === PUBLIC) return null;
	const folders = openFolders();
	if (saved) {
		return folders.find((folder) => trimUrl(folder.url) === saved) || null;
	}
	return ownerOf(activeFileUrl(), folders) || folders[0] || null;
}

/** The picked project when it is no longer open, else null. */
export function missingProject() {
	const saved = localStorage.getItem(PROJECT_KEY);
	if (!saved || saved === PUBLIC) return null;
	if (openFolders().some((folder) => trimUrl(folder.url) === saved)) {
		return null;
	}
	return { url: saved, name: Url.basename(saved) || saved };
}

/** The open folder that holds the active file when it is not the project. */
export function otherProjectOfActiveFile() {
	const owner = ownerOf(activeFileUrl(), openFolders());
	const project = projectFolder();
	if (!owner || !project || trimUrl(owner.url) === trimUrl(project.url)) {
		return null;
	}
	return owner;
}

/** Picks the project; `"public"` picks the shared /public folder. */
export function setProject(url) {
	localStorage.setItem(PROJECT_KEY, url === PUBLIC ? PUBLIC : trimUrl(url));
	for (const listener of listeners) listener();
}

/** Calls `listener` when a project is picked and when a folder opens or closes. */
export function onProjectChange(listener) {
	listeners.add(listener);
	globalThis.editorManager?.on(FOLDER_EVENTS, listener);
	return () => {
		listeners.delete(listener);
		globalThis.editorManager?.off(FOLDER_EVENTS, listener);
	};
}

/** The workspace for something the user started: asks when it was closed. */
export async function askWorkspace() {
	const missing = missingProject();
	if (missing) await chooseProject(`"${missing.name}" is closed. Work in:`);
	return getWorkspace();
}

/** Lets the user pick the project from the open folders or /public. */
export async function chooseProject(title = "Project") {
	const folders = openFolders();
	const current = projectFolder()
		? trimUrl(projectFolder().url)
		: missingProject()
			? ""
			: PUBLIC;
	const { default: select } = await import("dialogs/select");
	const url = await select(
		title,
		[
			...folders.map((folder) => ({
				value: trimUrl(folder.url),
				text: folder.title || Url.basename(folder.url),
				subText:
					toTerminalPath(folder.url) || "Not reachable from the terminal",
				icon: trimUrl(folder.url) === current ? "check" : "folder",
			})),
			{
				value: PUBLIC,
				text: "public",
				subText: "Kite's shared folder (/public)",
				icon: current === PUBLIC ? "check" : "folder",
			},
		],
		{ default: current },
	).catch(() => null);
	if (url) setProject(url);
	return projectFolder();
}

/**
 * The folder the agent works in: the chosen project, or the terminal's shared
 * /public folder when none is open or it was picked. Throws when the picked
 * project was closed, so nothing runs in another folder by accident.
 * @returns {Promise<{url: string, name: string, terminalPath: string|null}>}
 */
export async function getWorkspace() {
	const missing = missingProject();
	if (missing) {
		throw Object.assign(
			new Error(
				`The project "${missing.name}" is closed. Open it again or choose another project. Nothing was run.`,
			),
			{ code: "project-missing" },
		);
	}
	const folder = projectFolder();
	if (folder?.url) {
		return {
			url: folder.url.replace(/\/+$/, ""),
			name: folder.title || Url.basename(folder.url),
			terminalPath: toTerminalPath(folder.url),
		};
	}
	return {
		url: await kiteFolder(),
		name: "public",
		terminalPath: "/public",
	};
}

/** Kite's own folder, /public in the terminal; made when it is missing. */
export async function kiteFolder() {
	const dir = await getFilesDir();
	const url = `file://${dir}/public`;
	if (!(await fsOperation(url).exists())) {
		await fsOperation(`file://${dir}`).createDirectory("public");
	}
	return url;
}

/**
 * Resolves a workspace-relative path to a URL, refusing to leave the workspace.
 * @param {{url: string}} workspace
 * @param {string} path
 */
export function resolvePath(workspace, path = ".") {
	const parts = [];
	const inside = belowRoot(workspace, String(path).replace(/\\/g, "/"));
	for (const part of inside.split("/")) {
		if (!part || part === ".") continue;
		if (part === "..") {
			if (!parts.length) throw new Error(`Path escapes the workspace: ${path}`);
			parts.pop();
			continue;
		}
		parts.push(part);
	}
	return {
		url: parts.length ? Url.join(workspace.url, ...parts) : workspace.url,
		relative: parts.join("/") || ".",
		parts,
	};
}

/** Creates every missing folder of `parts` below the workspace root. */
export async function ensureFolders(workspace, parts) {
	let current = workspace.url;
	for (const part of parts) {
		const next = Url.join(current, part);
		if (!(await fsOperation(next).exists())) {
			await fsOperation(current).createDirectory(part);
		}
		current = next;
	}
	return current;
}

/** A full path of the machine becomes one below the workspace. */
function belowRoot({ vm, terminalPath }, path) {
	const root = (vm?.folder || terminalPath || "").replace(/\/+$/, "");
	if (root && `${path}/`.startsWith(`${root}/`)) return path.slice(root.length);
	if (!SYSTEM_FOLDER.test(path)) return path;
	throw new Error(
		`${path} is outside the workspace${root ? ` ${root}` : ""}, where the file tools work. For a path in the workspace leave out the "/" at the start. If the task needs that place, use run_command, or tell the user to choose that folder for this chat.`,
	);
}

function getFilesDir() {
	if (filesDir) return Promise.resolve(filesDir);
	return new Promise((resolve) => {
		const fallback = `/data/user/0/${globalThis.BuildInfo?.packageName || "com.kite.editor"}/files`;
		if (!globalThis.system?.getFilesDir) {
			resolve(fallback);
			return;
		}
		system.getFilesDir(
			(dir) => {
				filesDir = dir;
				resolve(dir);
			},
			() => resolve(fallback),
		);
	});
}

function openFolders() {
	return addedFolder.filter((folder) => folder?.url);
}

function ownerOf(url, folders) {
	if (!url) return null;
	return (
		folders
			.filter((folder) => url.startsWith(`${trimUrl(folder.url)}/`))
			.sort((a, b) => b.url.length - a.url.length)[0] || null
	);
}

function activeFileUrl() {
	return globalThis.editorManager?.activeFile?.uri || null;
}

function trimUrl(url) {
	return String(url || "").replace(/\/+$/, "");
}
