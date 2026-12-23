import fsOperation from "fileSystem";
import helpers from "utils/helpers";
import toTerminalPath from "utils/terminalPath";
import Url from "utils/Url";

const LOOK_AGAIN = 5000;

/** @type {Set<{folder: string, time: any, tell: () => void}>} */
const watches = new Set();
let timer = null;

/**
 * Calls back when something in a folder changes on disk, whoever did it: a
 * terminal, an agent, another app. Folders the device cannot watch (remote
 * ones) are simply not watched.
 *
 * Android reports most changes at once. It misses those another app makes
 * through another view of the storage, so a slow look at the folder's time
 * catches them.
 * @param {string} url
 * @param {(names: string[]) => void} onChange
 * @returns {() => void} stops watching
 */
export default function watchFolder(url, onChange) {
	const folder = realFolder(url);
	if (!folder || typeof globalThis.sdcard?.watchFolder !== "function") {
		return () => {};
	}
	let stopped = false;
	const watch = sdcard.watchFolder(
		Url.safe(folder),
		(names) => {
			if (!stopped) onChange(Array.isArray(names) ? names : []);
		},
		() => {},
	);
	const entry = { folder, time: null, tell: () => stopped || onChange([]) };
	watches.add(entry);
	void look(entry);
	timer ||= setInterval(lookAgain, LOOK_AGAIN);
	return () => {
		if (stopped) return;
		stopped = true;
		watch?.unwatch?.();
		watches.delete(entry);
		if (watches.size) return;
		clearInterval(timer);
		timer = null;
	};
}

/** The address of a folder on the phone's storage, null for remote ones. */
export function realFolder(url) {
	if (url?.startsWith("file://")) return url;
	// A folder of the Android picker has a real path on phone storage.
	const path = url?.startsWith("content://") ? toTerminalPath(url) : null;
	return path ? `file://${path}` : null;
}

async function lookAgain() {
	if (document.visibilityState === "hidden") return;
	for (const entry of [...watches]) await look(entry);
}

async function look(entry) {
	const stat = await fsOperation(entry.folder)
		?.stat?.()
		.catch(() => null);
	const time = helpers.getStatMtime(stat);
	if (time == null || time === entry.time) return;
	const first = entry.time == null;
	entry.time = time;
	if (!first) entry.tell();
}
