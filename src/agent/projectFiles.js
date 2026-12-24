import fsOperation from "fileSystem";
import { IGNORED } from "./search";

const MOST = 3000;
const LONGEST = 6000;

/**
 * The files and folders of a project, the top ones first. A very large or slow
 * project ends early.
 * @param {string} root
 * @returns {Promise<string[]>} paths in the project; a folder ends with "/"
 */
export default async function projectFiles(root) {
	const until = Date.now() + LONGEST;
	const paths = [];
	let level = [{ url: root, path: "" }];
	while (level.length && paths.length < MOST && Date.now() < until) {
		const lists = await Promise.all(level.map(entriesOf));
		level = lists.flat().filter(({ isFolder }) => isFolder);
		paths.push(...lists.flat().map(({ path }) => path));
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
