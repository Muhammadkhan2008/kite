let key = "";

/**
 * Gets the key of the local terminal server from TerminalKey.java. Await it
 * before withKey(). Without a key (iOS) the server is asked without one.
 */
export async function loadKey() {
	if (key || !globalThis.Executor?.terminalKey) return;
	try {
		key = await Executor.terminalKey();
	} catch (error) {
		console.warn("The terminal server has no key here", error);
	}
}

/**
 * Adds the key to an address of Kite's own terminal server or of a language
 * server it started. Never use it for an address the user typed.
 * @param {string} url
 */
export function withKey(url) {
	if (!key) return url;
	return `${url}${url.includes("?") ? "&" : "?"}key=${key}`;
}
