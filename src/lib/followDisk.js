import Url from "utils/Url";
import checkFiles from "./checkFiles";
import appSettings from "./settings";
import watchFolder, { realFolder } from "./watchFolder";

const SETTLE = 300;
const LOOK_AGAIN = 4000;

/**
 * Keeps open files the same as on disk while the app is used: when an agent
 * or a command in the terminal writes one, the editor shows the new text.
 * A file with unsaved edits is never replaced.
 */
export default function followDisk() {
	/** @type {Map<string, () => void>} watched folder -> stop */
	const watched = new Map();
	let timer = null;
	editorManager.on("update", () => {
		clearTimeout(timer);
		timer = setTimeout(update, SETTLE);
	});
	update();
	setInterval(checkShown, LOOK_AGAIN);

	function update() {
		const folders = new Set(
			editorManager.files
				.filter((file) => file.type === "editor" && file.uri)
				.map((file) => Url.dirname(file.uri)),
		);
		for (const [folder, stop] of watched) {
			if (folders.has(folder)) continue;
			stop();
			watched.delete(folder);
		}
		for (const folder of folders) {
			if (watched.has(folder)) continue;
			watched.set(
				folder,
				watchFolder(folder, (names) => reload(folder, names)),
			);
		}
	}
}

/**
 * Android does not report every write of another app, so the file on screen is
 * also looked at now and then. Only its time is read, unless that changed.
 */
function checkShown() {
	const file = editorManager.activeFile;
	if (document.visibilityState === "hidden" || !appSettings.value.checkFiles)
		return;
	if (file?.savedMtime == null || !realFolder(file.uri)) return;
	void checkFiles.quietly([file]);
}

function reload(folder, names) {
	if (!appSettings.value.checkFiles) return;
	const changed = editorManager.files.filter(
		(file) =>
			file.uri &&
			Url.dirname(file.uri) === folder &&
			(!names.length || names.includes(file.filename)),
	);
	if (changed.length) void checkFiles.quietly(changed);
}
