import fsOperation from "fileSystem";
import brand from "lib/brand";
import Url from "utils/Url";

/**
 * Opens Android's installer for an APK. Android shows what the app is and asks
 * the user, so nothing is installed by this call alone.
 * @param {string} url
 */
export default async function installApk(url) {
	const file = url.startsWith("file://") ? url : await copyToCache(url);
	await new Promise((resolve, reject) => {
		globalThis.system.installApk(file, resolve, (message) =>
			reject(
				new Error(
					message === "needs-permission"
						? `Allow "Install unknown apps" for ${brand.name} in the screen that opened, then try again.`
						: String(message),
				),
			),
		);
	});
}

/** Android's installer reads only real files. */
async function copyToCache(url) {
	const cache = globalThis.CACHE_STORAGE;
	const name = "install.apk";
	const file = Url.join(cache, name);
	const bytes = await fsOperation(url).readFile();
	await fsOperation(file)
		.delete()
		.catch(() => {});
	await fsOperation(cache).createFile(name, bytes);
	return file;
}
