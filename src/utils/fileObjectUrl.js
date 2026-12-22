import fsOperation from "fileSystem";
import loadMimeTypes from "./mimeTypes";

/**
 * Reads a file into an address that a page element can show. A picture that is
 * text (SVG) is drawn only when its type is given.
 * @param {string} url
 * @returns {Promise<string>} to be given to URL.revokeObjectURL() in the end
 */
export default async function fileObjectUrl(url) {
	const fs = fsOperation(url);
	const [stat, bytes, mimeTypes] = await Promise.all([
		fs.stat(),
		fs.readFile(),
		loadMimeTypes(),
	]);
	return URL.createObjectURL(
		new Blob([bytes], { type: mimeTypes.lookup(stat.name) || stat.type || "" }),
	);
}
