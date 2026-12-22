import toTerminalPath from "utils/terminalPath";

/**
 * Calls back when something in a folder changes on disk, whoever did it: a
 * terminal, an agent, another app. Folders the device cannot watch (remote
 * ones) are simply not watched.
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
		folder,
		(names) => {
			if (!stopped) onChange(Array.isArray(names) ? names : []);
		},
		() => {},
	);
	return () => {
		if (stopped) return;
		stopped = true;
		watch?.unwatch?.();
	};
}

function realFolder(url) {
	if (url?.startsWith("file://")) return url;
	// A folder of the Android picker has a real path on phone storage.
	const path = url?.startsWith("content://") ? toTerminalPath(url) : null;
	return path ? `file://${encodeURI(path)}` : null;
}
