import fsOperation from "fileSystem";

/**
 * Deletes a file or a folder with all that is in it.
 * @param {string} url
 * @param {boolean} isDirectory
 */
export default async function deleteEntry(url, isDirectory) {
	const fs = fsOperation(url);
	if (!isDirectory || !url.startsWith("content:")) {
		await fs.delete();
		return;
	}
	try {
		// First without looking inside: a link must not empty its target.
		await fs.delete();
	} catch (error) {
		// Terminal apps only delete a folder that is empty.
		const entries = await fs.lsDir();
		if (!entries?.length) throw error;
		for (const entry of entries)
			await deleteEntry(entry.url, entry.isDirectory);
		await fs.delete();
	}
}
