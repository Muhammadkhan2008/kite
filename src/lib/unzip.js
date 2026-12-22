import fsOperation from "fileSystem";
import Url from "utils/Url";

/** Such a path does not belong to the folder the zip is unpacked into. */
const ABSOLUTE = /^(\/|[A-Za-z]:[\\/])/;

/**
 * Unpacks a zip into a folder that exists.
 * @param {string} dir
 */
export default function unzipInto(dir) {
	/** What was at a place before: its bytes, or null for a new file. */
	const before = new Map();
	/** Folders that are there, or are being made. */
	const folders = new Map([["", Promise.resolve()]]);
	// Only the phone's own files can be written side by side.
	const atOnce = dir.startsWith("file:") ? 2 : 1;
	return { write, undo };

	/**
	 * Writes every file, or throws at the first one that cannot be written.
	 * @param {import("jszip")} zip
	 * @param {object} [options]
	 * @param {string} [options.from] unpack only what is in this folder of the zip
	 * @param {Map<string, string>} [options.replace] other texts, by name
	 * @param {(path: string, data: ArrayBuffer|string, done: number) => any} [options.onfile]
	 * called before each file; throw to stop
	 * @returns {Promise<{files: string[], skipped: string[]}>} what was
	 * written, and names that were left out because they are absolute paths
	 */
	async function write(zip, { from = "", replace, onfile } = {}) {
		const names = Object.keys(zip.files).filter((name) =>
			name.startsWith(from),
		);
		const skipped = names.filter((name) => ABSOLUTE.test(name));
		const wanted = names.filter((name) => !ABSOLUTE.test(name));
		const files = [];
		for (let i = 0; i < wanted.length; i += atOnce) {
			const results = await Promise.allSettled(
				wanted.slice(i, i + atOnce).map(writeEntry),
			);
			const failed = results.find(({ status }) => status === "rejected");
			if (failed) throw failed.reason;
		}
		return { files, skipped };

		async function writeEntry(name) {
			const path = insidePath(name.slice(from.length));
			if (!path) return;
			if (zip.files[name].dir || /[\\/]$/.test(name)) return makeFolder(path);
			const data =
				replace?.get(name) ?? (await zip.files[name].async("arraybuffer"));
			await onfile?.(path, data, files.length);
			await writeFile(path, data);
			files.push(path);
		}
	}

	async function writeFile(path, data) {
		const url = Url.join(dir, path);
		const file = fsOperation(url);
		const [parent, name] = split(path);
		await makeFolder(parent);
		const old = (await file.exists()) ? await file.readFile() : null;
		if (!before.has(url)) before.set(url, old);
		if (old === null) await fsOperation(folderUrl(parent)).createFile(name);
		else if (same(old, data)) return;
		await file.writeFile(data);
	}

	function makeFolder(path) {
		if (!folders.has(path)) folders.set(path, make());
		return folders.get(path);

		async function make() {
			const [parent, name] = split(path);
			await makeFolder(parent);
			if (await fsOperation(folderUrl(path)).exists()) return;
			await fsOperation(folderUrl(parent)).createDirectory(name);
		}
	}

	function folderUrl(path) {
		return path ? Url.join(dir, path) : dir;
	}

	/** Puts back every file as it was before write(). */
	async function undo() {
		for (const [url, old] of before) {
			const file = fsOperation(url);
			if (old !== null) await file.writeFile(old);
			else if (await file.exists()) await file.delete();
		}
		before.clear();
	}
}

/** A name in a zip as a path that cannot lead out of the folder. */
function insidePath(name) {
	const inside = [];
	for (const part of name.replace(/\\/g, "/").split("/")) {
		if (part === "..") inside.pop();
		else if (part && part !== ".") inside.push(part);
	}
	return inside.join("/");
}

/** @returns {[string, string]} the folder and the name */
function split(path) {
	const at = path.lastIndexOf("/");
	return [path.slice(0, Math.max(at, 0)), path.slice(at + 1)];
}

function same(old, data) {
	if (typeof data === "string" || typeof old === "string") return old === data;
	const [a, b] = [new Uint8Array(old), new Uint8Array(data)];
	return a.length === b.length && a.every((byte, i) => byte === b[i]);
}
