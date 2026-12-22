/**
 * Decodes a part of a url. A name such as "50% off" is no encoded text: it
 * stays as it is.
 * @param {string} text
 */
export default function decodeText(text) {
	try {
		return decodeURIComponent(text);
	} catch {
		return text;
	}
}
