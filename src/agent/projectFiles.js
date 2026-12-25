import fsOperation from "fileSystem";
import { IGNORED } from "./search";

const MOST = 3000;
const LONGEST = 6000;
const AT_ONCE = 12;

/**
 * The files and folders of a project, the top ones first. A very large or slow
 * project ends early.
 * @param {string} root
 * @returns {Promise<string[]>} paths in the project; a folder ends with "/"
 */
export default async function projectFiles(root) {
	const until = Date.now() + LONGEST;
	const paths = [];
	const folders = [{ url: root, path: "" }];
	while (folders.length && paths.length < MOST && Date.now() < until) {
		// A few at a time: a server answers one after the other, and what was
		// asked cannot be taken back.
		const lists = await Promise.all(folders.splice(0, AT_ONCE).map(entriesOf));
		for (const entry of lists.flat()) {
			paths.push(entry.path);
			if (entry.isFolder) folders.push(entry);
		}
	}
	return paths.slice(0, MOST);
}

async function entriesOf({ url, path }) {
	try {
		const entries = await fsOperation(url).lsDir();
		return entries
			.filter(({ name }) => !IGNORED.has(name))
			.map((entry) => ({
				url: entry.url,
				isFolder: entry.isDirectory,
				path: `${path}${entry.name}${entry.isDirectory ? "/" : ""}`,
			}))
			.sort((a, b) => a.path.localeCompare(b.path));
	} catch (error) {
		console.error(error);
		return [];
	}
}
