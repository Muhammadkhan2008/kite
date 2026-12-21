import fsOperation from "fileSystem";
import { addedFolder } from "lib/openFolder";
import Url from "utils/Url";

const PROJECT_KEY = "kite.project";
const listeners = new Set();
let filesDir = null;

/**
 * The project the agent, CLIs and runners work in. The user's pick wins; with
 * no pick it is the open folder that holds the active file, then the first
 * open folder. Never guesses between folders silently once one is chosen.
 * @returns {{url: string, title?: string}|null}
 */
export function projectFolder() {
	const folders = openFolders();
	if (!folders.length) return null;
	const saved = localStorage.getItem(PROJECT_KEY);
	const chosen = folders.find((folder) => trimUrl(folder.url) === saved);
	return chosen || ownerOf(activeFileUrl(), folders) || folders[0];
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

export function setProject(url) {
	localStorage.setItem(PROJECT_KEY, trimUrl(url));
	for (const listener of listeners) listener();
}

/** Calls `listener` whenever the user picks another project. */
export function onProjectChange(listener) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

/** Lets the user pick the project from the open folders. */
export async function chooseProject() {
	const folders = openFolders();
	if (folders.length < 2) return projectFolder();
	const current = trimUrl(projectFolder()?.url || "");
	const { default: select } = await import("dialogs/select");
	const url = await select(
		"Project",
		folders.map((folder) => ({
			value: trimUrl(folder.url),
			text: folder.title || Url.basename(folder.url),
			subText: toTerminalPath(folder.url) || "Not reachable from the terminal",
			icon: trimUrl(folder.url) === current ? "check" : "folder",
		})),
		{ default: current },
	).catch(() => null);
	if (url) setProject(url);
	return projectFolder();
}

/**
 * The folder the agent works in: the chosen project, or the terminal's shared
 * /public folder when no folder is open.
 * @returns {Promise<{url: string, name: string, terminalPath: string|null}>}
 */
export async function getWorkspace() {
	const folder = projectFolder();
	if (folder?.url) {
		return {
			url: folder.url.replace(/\/+$/, ""),
			name: folder.title || Url.basename(folder.url),
			terminalPath: toTerminalPath(folder.url),
		};
	}
	const dir = await getFilesDir();
	const publicUrl = `file://${dir}/public`;
	if (!(await fsOperation(publicUrl).exists())) {
		await fsOperation(`file://${dir}`).createDirectory("public");
	}
	return {
		url: publicUrl,
		name: "public",
		terminalPath: "/public",
	};
}

/**
 * Resolves a workspace-relative path to a URL, refusing to leave the workspace.
 * @param {{url: string}} workspace
 * @param {string} path
 */
export function resolvePath(workspace, path = ".") {
	const parts = [];
	for (const part of String(path).replace(/\\/g, "/").split("/")) {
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

/** Text of a file, from the editor when it is open there (unsaved edits). */
export async function readText(url) {
	const open = editorManager.getFile(url, "uri");
	if (open?.type === "editor" && open.session) {
		return open.session.doc.toString();
	}
	return fsOperation(url).readFile("utf8");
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

/**
 * Path of a `file://` URL as seen inside the Alpine environment, or null when
 * the terminal cannot reach it (storage-access URIs, SFTP, FTP).
 * @param {string} url
 */
export function toTerminalPath(url) {
	if (url?.startsWith("content://")) return safTerminalPath(url);
	if (!url?.startsWith("file://")) return null;
	const path = decodeURIComponent(url.slice("file://".length)).replace(
		/\/+$/,
		"",
	);
	const inFiles = /^\/data\/(?:user\/0|data)\/[^/]+\/files(\/.*)?$/.exec(path);
	if (inFiles) {
		const rest = inFiles[1] || "";
		if (rest.startsWith("/public")) return rest;
		if (rest.startsWith("/alpine/")) return rest.slice("/alpine".length);
		return null;
	}
	if (/^\/(sdcard|storage)(\/|$)/.test(path)) return path;
	return null;
}

/**
 * Phone storage opened through the Android folder picker
 * (content://com.android.externalstorage.documents/...) maps to /sdcard
 * (primary) or /storage/<volume> inside Alpine.
 */
function safTerminalPath(url) {
	const match =
		/^content:\/\/com\.android\.externalstorage\.documents\/(?:tree|document)\/([^/]+)(?:\/document\/([^/]+))?/.exec(
			url,
		);
	if (!match) return null;
	let docId = url.includes("::")
		? url.split("::").pop()
		: decodeURIComponent(match[2] || match[1]);
	if (!docId.includes(":")) docId = decodeURIComponent(docId);
	const colon = docId.indexOf(":");
	if (colon < 0) return null;
	const volume = docId.slice(0, colon);
	const rest = docId.slice(colon + 1).replace(/^\/+|\/+$/g, "");
	const root = volume === "primary" ? "/sdcard" : `/storage/${volume}`;
	return rest ? `${root}/${rest}` : root;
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
