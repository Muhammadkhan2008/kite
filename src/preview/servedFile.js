import fsOperation from "fileSystem";
import Url from "utils/Url";

/** Remote files share one connection, so they are read one by one. */
let remote = Promise.resolve();

/**
 * The address the phone's own HTTP server can stream a project file from.
 * @param {string} url
 * @returns {Promise<string>} rejects when the file cannot be read
 */
export default async function servedFile(url) {
	const protocol = Url.getProtocol(url);
	// A "#" or "%" in a file's name must not end or change the address.
	if (protocol === "file:") return Url.safe(url);
	if (protocol === "content:") {
		return new Promise((resolve, reject) =>
			sdcard.formatUri(url, resolve, reject),
		);
	}
	const copy = remote.then(() => cached(url, protocol));
	remote = copy.catch(() => {});
	return copy;
}

/** Always the same copy, so a page that loads often does not fill the phone. */
async function cached(url, protocol) {
	const data = await fsOperation(url).readFile();
	// Reading over FTP or SFTP leaves the file in the cache already.
	if (/^s?ftp:$/.test(protocol)) {
		return Url.join(CACHE_STORAGE, protocol.slice(0, -1) + url.hashCode());
	}
	const name = String(url.hashCode());
	const file = fsOperation(Url.join(CACHE_STORAGE, name));
	if (await file.exists()) await file.writeFile(data);
	else await fsOperation(CACHE_STORAGE).createFile(name, data);
	return Url.join(CACHE_STORAGE, name);
}
