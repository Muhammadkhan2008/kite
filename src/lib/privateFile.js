import fsOperation from "fileSystem";
import Url from "utils/Url";

/**
 * Kite's folder that no other app can read. DATA_STORAGE is not it: that one
 * is on shared storage, where Android 10 and older let other apps look.
 */
export function privateFolder() {
	return globalThis.Bridge?.file?.dataDirectory || DATA_STORAGE;
}

/**
 * Writes a file for one command in the terminal.
 * @param {string} name
 * @param {string} text
 * @returns {Promise<string>} its path in the terminal
 */
export async function writePrivate(name, text) {
	const folder = privateFolder();
	await fsOperation(folder).createFile(name, text);
	return Url.join(folder, name).replace(/^file:\/\//, "");
}
