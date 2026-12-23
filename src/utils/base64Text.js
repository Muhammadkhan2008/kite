const PART = 0x8000;

/** @returns {string} the text's UTF-8 bytes as Base64 */
export function toBase64(text) {
	const bytes = new TextEncoder().encode(text);
	let binary = "";
	// All bytes at once are too many arguments for one call.
	for (let at = 0; at < bytes.length; at += PART) {
		binary += String.fromCharCode(...bytes.subarray(at, at + PART));
	}
	return btoa(binary);
}

/**
 * @param {string} base64 also the kind for web addresses (- and _)
 * @returns {string}
 * @throws {Error} when it is not Base64 or does not hold text
 */
export function fromBase64(base64) {
	const usual = base64.trim().replace(/-/g, "+").replace(/_/g, "/");
	let binary;
	try {
		binary = atob(usual);
	} catch {
		throw new Error("This is not valid Base64");
	}
	try {
		return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
			Uint8Array.from(binary, (char) => char.charCodeAt(0)),
		);
	} catch {
		throw new Error("This Base64 holds a file, not text");
	}
}
