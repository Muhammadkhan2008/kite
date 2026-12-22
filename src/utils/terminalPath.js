import decodeText from "./decodeText";

/**
 * Path of a `file://` URL as seen inside the Alpine environment, or null when
 * the terminal cannot reach it (storage-access URIs, SFTP, FTP).
 * @param {string} url
 */
export default function toTerminalPath(url) {
	if (url?.startsWith("content://")) return safTerminalPath(url);
	if (!url?.startsWith("file://")) return null;
	const path = decodeText(url.slice("file://".length)).replace(/\/+$/, "");
	const inFiles = /^\/data\/(?:user\/0|data)\/[^/]+\/files(\/.*)?$/.exec(path);
	if (inFiles) {
		const rest = inFiles[1] || "";
		if (rest.startsWith("/public")) return rest;
		if (rest.startsWith("/alpine/")) return rest.slice("/alpine".length);
		return null;
	}
	if (/^\/(sdcard|storage)(\/|$)/.test(path)) return path;
	return null;
}

/**
 * Phone storage opened through the Android folder picker
 * (content://com.android.externalstorage.documents/...) maps to /sdcard
 * (primary) or /storage/<volume> inside Alpine.
 */
function safTerminalPath(url) {
	const match =
		/^content:\/\/com\.android\.externalstorage\.documents\/(?:tree|document)\/([^/]+)(?:\/document\/([^/]+))?/.exec(
			url,
		);
	if (!match) return null;
	let docId = url.includes("::")
		? url.split("::").pop()
		: decodeText(match[2] || match[1]);
	if (!docId.includes(":")) docId = decodeText(docId);
	const colon = docId.indexOf(":");
	if (colon < 0) return null;
	const volume = docId.slice(0, colon);
	const rest = docId.slice(colon + 1).replace(/^\/+|\/+$/g, "");
	const root = volume === "primary" ? "/sdcard" : `/storage/${volume}`;
	return rest ? `${root}/${rest}` : root;
}

/**
 * The address of a path as programs in Alpine write it. /public, /home and
 * /root are one folder there: init-sandbox.sh binds all three to it.
 * @param {string} path
 */
export function fromTerminalPath(path) {
	const packageName = globalThis.BuildInfo?.packageName || "com.kite.editor";
	const files = `/data/user/0/${packageName}/files`;
	const home = /^\/(?:public|home|root)(\/.*)?$/.exec(path);
	if (home) return `file://${files}/public${home[1] || ""}`;
	if (/^\/(sdcard|storage|data)(\/|$)/.test(path)) return `file://${path}`;
	return path.startsWith("/") ? `file://${files}/alpine${path}` : path;
}
