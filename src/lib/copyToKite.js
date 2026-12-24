import fsOperation from "fileSystem";
import copyEntry from "utils/copyEntry";
import Url from "utils/Url";

/** Can be installed or built again, and is broken after a copy anyway. */
const LEFT_OUT = ["node_modules", ".venv", "venv", "__pycache__", ".gradle"];

/**
 * Copies a project into Kite's own storage, where npm packages, links and
 * programs work. The project itself stays as it is.
 * @param {string} url
 * @param {string} name
 * @param {string} target folder in Kite's storage
 * @returns {Promise<{url: string, name: string, files: number, left: number}>}
 */
export default async function copyToKite(url, name, target) {
	const taken = (await fsOperation(target).lsDir()).map((entry) => entry.name);
	const free = freeName(name, taken);
	try {
		const { copied, skipped } = await copyEntry(url, target, {
			name: free,
			excludePatterns: LEFT_OUT.map((folder) => `**/${folder}/`),
		});
		return {
			url: Url.join(target, free),
			name: free,
			files: copied,
			left: skipped,
		};
	} catch (error) {
		// Half a project would look like the whole one.
		const half = fsOperation(Url.join(target, free));
		if (await half.exists()) await half.delete();
		throw error;
	}
}

function freeName(name, taken) {
	const plain = name.replace(/[\\/:*?"<>|]/g, "-") || "project";
	let free = plain;
	for (let count = 2; taken.includes(free); count++) {
		free = `${plain}-${count}`;
	}
	return free;
}
