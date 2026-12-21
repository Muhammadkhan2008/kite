/* Imports stay lazy: lib/alpine loads this in plain (non-UI) contexts. */

/** `kite <path>` asks the app to open a path with OSC 7777. */
const OPEN_REQUEST =
	/\u001b\]7777;open;(file|folder);([^\u0007\u001b]*)(?:\u0007|\u001b\\)/g;
const ALLOWED_ROOTS = /^\/(public|sdcard|storage|home|root|tmp)(\/|$)/;

/**
 * Takes `kite` open requests out of a background command's output, so tools
 * that run without a terminal (agent commands, CLI chats) can open projects.
 * @param {string} text raw output
 * @returns {{text: string, requests: Array<{type: "file"|"folder", path: string}>}}
 */
export function extractOpenRequests(text) {
	const requests = [];
	const rest = String(text).replace(OPEN_REQUEST, (_, type, path) => {
		requests.push({ type, path });
		return "";
	});
	return { text: rest, requests };
}

/**
 * Opens a path from inside Alpine in the editor (file) or sidebar (folder).
 * Paths outside the user's folders are refused.
 * @returns {Promise<{ok: boolean, message: string}>}
 */
export async function openAlpinePath(type, path) {
	const clean = normalize(path);
	if (!clean || !ALLOWED_ROOTS.test(clean)) {
		return report(false, `Kite will not open ${path || "an empty path"}`);
	}
	try {
		const { loadTerminalManager } = await import("components/terminal/loader");
		const manager = await loadTerminalManager();
		const uri = manager.convertProotPath(clean);
		const name = clean.split("/").pop() || clean;
		if (type === "folder") {
			const { default: openFolder } = await import("lib/openFolder");
			await openFolder(uri, { name, saveState: true, listFiles: true });
			return report(true, `Opened folder: ${name}`);
		}
		const { default: openFile } = await import("lib/openFile");
		await openFile(uri, { render: true });
		return report(true, `Opened ${name}`);
	} catch (error) {
		return report(false, `Could not open ${clean}: ${error?.message || error}`);
	}
}

/** Opens every request found in `text` and returns the cleaned text. */
export function handleOpenRequests(text) {
	const { text: rest, requests } = extractOpenRequests(text);
	for (const { type, path } of requests) void openAlpinePath(type, path);
	return rest;
}

function normalize(path) {
	const parts = [];
	for (const part of String(path || "").split("/")) {
		if (!part || part === ".") continue;
		if (part === "..") parts.pop();
		else parts.push(part);
	}
	return parts.length ? `/${parts.join("/")}` : "";
}

function report(ok, message) {
	import("components/toast").then(({ default: toast }) => toast(message));
	return { ok, message };
}
