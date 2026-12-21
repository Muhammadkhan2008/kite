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

/**
 * Reads `kite` requests from a stream of output chunks. A request split
 * across chunks is held back until it is complete. `onRequest` gets, for
 * each request, a promise of what Kite reported after opening the path.
 * @param {(result: Promise<{ok: boolean, message: string}>) => void} [onRequest]
 * @returns {(chunk: string) => string} chunk without the requests
 */
const MARKER = "\u001b]7777";

export function openRequestReader(onRequest) {
	let held = "";
	return (chunk) => {
		const data = held + String(chunk);
		held = "";
		let text = data;
		const start = data.lastIndexOf(MARKER);
		if (start >= 0 && !/[\u0007]|\u001b\\/.test(data.slice(start + 1))) {
			held = data.slice(start);
			text = data.slice(0, start);
		} else {
			// The chunk may end in the middle of the marker itself ("\u001b]77").
			for (
				let size = Math.min(MARKER.length - 1, data.length);
				size > 0;
				size--
			) {
				if (MARKER.startsWith(data.slice(-size))) {
					held = data.slice(-size);
					text = data.slice(0, -size);
					break;
				}
			}
		}
		const { text: rest, requests } = extractOpenRequests(text);
		for (const { type, path } of requests) {
			onRequest?.(openAlpinePath(type, path));
		}
		return rest;
	};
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
