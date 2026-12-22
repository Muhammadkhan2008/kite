import fsOperation from "fileSystem";
import loader from "dialogs/loader";
import JSZip from "jszip";
import freeName from "utils/freeName";
import helpers from "utils/helpers";
import Url from "utils/Url";

/**
 * Packs files and folders into a new zip next to them. Nothing stays behind
 * when it fails or is cancelled.
 * @param {string} dir where the zip goes
 * @param {string[]} urls
 * @returns {Promise<boolean>} whether there is a zip now
 */
export default async function exportZip(dir, urls) {
	const zip = new JSZip();
	let isCancelled = false;
	let file = "";
	const $loader = loader.create(strings.loading, "Compressing files", {
		timeout: 3000,
		oncancel: () => {
			isCancelled = true;
		},
	});

	try {
		for (const url of urls) {
			const { isDirectory } = await fsOperation(url).stat();
			await add(zip, { url, name: Url.basename(url), isDirectory });
		}
		const data = await zip.generateAsync(
			{ type: "arraybuffer", compression: "DEFLATE" },
			({ percent }) =>
				$loader.setMessage(`Compressing files (${Math.round(percent)}%)`),
		);
		stopIfCancelled();
		const name = urls.length === 1 ? Url.basename(urls[0]) : "archive";
		const zipName = await freeName(dir, name, ".zip");
		$loader.setMessage(`Saving ${zipName}`);
		file = Url.join(dir, zipName);
		await fsOperation(dir).createFile(zipName, data);
		toast(`${strings.success}: ${zipName}`);
		return true;
	} catch (error) {
		if (file) await removeRest(file);
		if (!isCancelled) helpers.error(error);
		return false;
	} finally {
		$loader.destroy();
	}

	async function add(folder, { url, name, isDirectory }) {
		stopIfCancelled();
		$loader.setMessage(`Reading ${name}`);
		if (!isDirectory) {
			folder.file(name, await fsOperation(url).readFile());
			return;
		}
		const inside = folder.folder(name);
		for (const entry of await fsOperation(url).lsDir())
			await add(inside, entry);
	}

	function stopIfCancelled() {
		if (isCancelled) throw new Error(strings.cancelled);
	}
}

/** A cut zip looks like a good one. */
async function removeRest(url) {
	try {
		if (await fsOperation(url).exists()) await fsOperation(url).delete();
	} catch (error) {
		console.error(error);
	}
}
