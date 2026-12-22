import fsOperation from "fileSystem";
import deleteEntry from "./deleteEntry";
import helpers from "./helpers";
import isTermux from "./isTermux";
import Url from "./Url";

/**
 * Lets something new take the place of a file or a folder. The old one waits
 * under another name: it is deleted when the new one is there, and comes back
 * when that fails, for example on a full phone.
 * @param {string} url what is replaced
 * @param {() => Promise<string|null>} make makes the new one
 * @returns {Promise<string|null>} what make() returns, null for nothing made
 */
export default async function replaceEntry(url, make) {
	const { isDirectory } = await fsOperation(url).stat();
	if (isTermux(url)) {
		await deleteEntry(url, isDirectory);
		return make();
	}

	const name = Url.basename(url);
	const waiting = `${name}.${helpers.uuid()}`;
	const old = await fsOperation(url).renameTo(waiting);
	let made = null;
	try {
		made = await make();
	} finally {
		if (!made) await putBack();
	}
	if (made) await deleteEntry(old, isDirectory);
	return made;

	async function putBack() {
		try {
			const half = fsOperation(url);
			if (await half.exists())
				await deleteEntry(url, (await half.stat()).isDirectory);
			await fsOperation(old).renameTo(name);
		} catch (error) {
			console.error(error);
			throw new Error(`"${name}" was not replaced. It is now "${waiting}".`);
		}
	}
}
