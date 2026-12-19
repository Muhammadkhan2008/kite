import fsOperation from "fileSystem";
import { addedFolder } from "lib/openFolder";
import Url from "utils/Url";

let filesDir = null;

/**
 * The folder the agent works in: the first folder open in the sidebar, or the
 * terminal's shared /public folder when none is open.
 * @returns {Promise<{url: string, name: string, terminalPath: string|null}>}
 */
export async function getWorkspace() {
	const folder = addedFolder[0];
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
