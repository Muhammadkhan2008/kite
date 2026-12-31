import fsOperation from "fileSystem";
import sidebarApps from "sidebarApps";
import { setProject, toTerminalPath } from "agent/workspace";
import { loadTerminalManager } from "components/terminal/loader";
import openFileInEditor from "lib/openFile";
import openFolderInSidebar, { addedFolder } from "lib/openFolder";

/** The user's own folders. Everything else is Kite's or Alpine's inside. */
const ALLOWED = /^\/(public|sdcard|storage|home|root|tmp|mnt|opt|srv)(\/|$)/;

/**
 * An absolute path from `path` as typed in `folder`.
 * @param {string} path
 * @param {string} [folder]
 */
export function absolute(path, folder = "/public") {
	const text = String(path || ".").replace(/^~(?=\/|$)/, "/public");
	const parts = [];
	for (const part of (text.startsWith("/") ? text : `${folder}/${text}`).split(
		"/",
	)) {
		if (!part || part === ".") continue;
		if (part === "..") parts.pop();
		else parts.push(part);
	}
	return `/${parts.join("/")}`;
}

/**
 * A path as programs in the terminal write it, as Kite's own address.
 * @returns {Promise<{path: string, url: string, name: string, isFolder: boolean}>}
 */
export async function locate(path) {
	if (/^\/data\/data\/com\.termux\//.test(path)) {
		throw new Error(
			`${path} is inside Termux, where Android lets no other app in. Keep the project on phone storage, for example ~/storage/shared/projects, so both can open it.`,
		);
	}
	if (!ALLOWED.test(path)) {
		throw new Error(
			`${path} is not one of the user's folders. Kite opens /public, /home, /root, /tmp, /sdcard and /storage.`,
		);
	}
	const manager = await loadTerminalManager();
	const url = manager.convertProotPath(path);
	const stat = await fsOperation(url)
		.stat()
		.catch(() => null);
	if (!stat || stat.exists === false) throw new Error(`${path} does not exist`);
	return {
		path,
		url,
		name: path.split("/").pop() || path,
		isFolder: Boolean(stat.isDirectory),
	};
}

/** Opens a file in the editor, at a line when there is one. */
export async function openFile({ url, path }, line, column) {
	await openFileInEditor(url, { render: true });
	if (line) {
		const { editor } = editorManager;
		const last = editor.state?.doc?.lines || line;
		editor.gotoLine(Math.min(line, last), Math.max(0, (column || 1) - 1));
	}
	return `Opened ${path}${line ? ` at line ${line}` : ""} in the editor.`;
}

/**
 * Opens a folder in the file explorer, unfolds it and makes it the project.
 * @param {boolean} [show] also show the explorer
 */
export async function openFolder({ url, path, name }, show) {
	const known = openRoot(url, path);
	if (!known) {
		openFolderInSidebar(url, { name, saveState: true, listFiles: true });
	}
	const folder = known || openRoot(url, path);
	if (folder?.$node && !folder.$node.unclasped) folder.$node.expand();
	if (folder) setProject(folder.url);
	if (show) sidebarApps.open("files");
	return `${known ? `${path} is open` : `Opened ${path}`} in Kite's file explorer. It is the current project now.`;
}

/** The same folder may be open under another address (Android's picker). */
function openRoot(url, path) {
	return addedFolder.find(
		(folder) =>
			folder.url.replace(/\/+$/, "") === url ||
			onPhone(toTerminalPath(folder.url)) === onPhone(path),
	);
}

function onPhone(path) {
	return path?.replace(/^\/storage\/emulated\/0(?=\/|$)/, "/sdcard");
}
