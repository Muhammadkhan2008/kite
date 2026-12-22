import fsOperation from "fileSystem";
import isTermux from "./isTermux";
import Url from "./Url";

/**
 * Renames a file or a folder. Android, servers and the terminal replace what
 * has the new name already without a word, so this looks first.
 * @param {string} url
 * @param {string} name
 * @returns {Promise<string>} the new url
 */
export default async function renameEntry(url, name) {
	if (await isTaken(url, name)) {
		throw new Error(
			`"${name}" already exists in this folder. Nothing was renamed.`,
		);
	}
	const fs = fsOperation(url);
	if (!isTermux(url)) return fs.renameTo(name);

	const dir = Url.dirname(url);
	await fsOperation(dir).createFile(name, await fs.readFile());
	await fs.delete();
	return Url.join(dir, name);
}

async function isTaken(url, name) {
	const dir = Url.dirname(url);
	try {
		if (Url.basename(url).toLowerCase() !== name.toLowerCase())
			return await fsOperation(Url.join(dir, name)).exists();
		// Only other capitals: in the phone's storage that is the same file.
		const entries = await fsOperation(dir).lsDir();
		return entries.some((entry) => entry.name === name);
	} catch (error) {
		// A file that was opened alone does not show what is next to it.
		console.warn(error);
		return false;
	}
}
