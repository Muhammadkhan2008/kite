import fsOperation from "fileSystem";
import loader from "dialogs/loader";
import JSZip from "jszip";
import unzipInto from "lib/unzip";
import freeName from "utils/freeName";
import helpers from "utils/helpers";
import Url from "utils/Url";

/**
 * Unpacks a zip the user picks into a new folder. Nothing stays behind when
 * it fails or is cancelled.
 * @param {string} dir where the new folder goes
 */
export default async function importZip(dir) {
	let isCancelled = false;
	let folder = "";
	let $loader;

	try {
		const picked = await pick();
		if (!picked) return;
		$loader = loader.create(strings.loading, "Importing zip file...", {
			timeout: 10000,
			oncancel: () => {
				isCancelled = true;
			},
		});
		const zip = await JSZip.loadAsync(await fsOperation(picked.uri).readFile());
		stopIfCancelled();
		const file = picked.filename || Url.basename(picked.uri);
		const name = await freeName(dir, file.replace(/\.zip$/i, ""));
		await fsOperation(dir).createDirectory(name);
		folder = Url.join(dir, name);
		const total = Object.keys(zip.files).length;
		await unzipInto(folder).write(zip, {
			from: onlyFolder(zip),
			onfile: (path, data, done) => {
				stopIfCancelled();
				const percent = Math.round((done / total) * 100);
				$loader.setMessage(`Extracting ${path} (${percent}%)`);
			},
		});
		toast(strings.success);
	} catch (error) {
		if (folder) await fsOperation(folder).delete().catch(console.error);
		if (!isCancelled) helpers.error(error);
	} finally {
		$loader?.destroy();
	}

	function stopIfCancelled() {
		if (isCancelled) throw new Error(strings.cancelled);
	}
}

/**
 * GitHub and Kite pack a project inside one folder ("shop-main/"): the new
 * folder takes its place. A Mac adds its own "__MACOSX/".
 */
function onlyFolder(zip) {
	const roots = new Set(
		Object.keys(zip.files)
			.map((name) => name.slice(0, name.indexOf("/") + 1))
			.filter((root) => root !== "__MACOSX/"),
	);
	return roots.size === 1 ? [...roots][0] : "";
}

/** @returns {Promise<{uri: string, filename?: string}|null>} */
function pick() {
	return new Promise((resolve, reject) => {
		sdcard.openDocumentFile(
			resolve,
			(error) => {
				if (helpers.isCancelled(error)) resolve(null);
				else reject(error);
			},
			"application/zip",
		);
	});
}
