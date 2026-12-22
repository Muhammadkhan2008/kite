import settings from "lib/settings";
import {
	decode,
	detectEncoding,
	encode,
	getEncodingName,
	UTF8,
} from "./encodings";

/**
 * The encoding to open a file with: the user's choice, unless that is UTF-8
 * and the bytes are something else. Saved as UTF-8, their letters would be lost.
 * @param {ArrayBuffer} bytes
 * @returns {Promise<string>}
 */
export async function encodingOf(bytes) {
	const wanted = getEncodingName(settings.value.defaultFileEncoding);
	return wanted === UTF8 ? detectEncoding(bytes) : wanted;
}

/**
 * @param {{readFile: () => Promise<ArrayBuffer>}} file
 * @returns {Promise<{text: string, encoding: string}>}
 */
export async function readTextFile(file) {
	const bytes = await file.readFile();
	const encoding = await encodingOf(bytes);
	return { text: await decode(bytes, encoding), encoding };
}

/**
 * The encoding to save a text with: the file's own, or UTF-8 when the text has
 * letters that the file's own lacks (they would be saved as "?").
 * @param {string} text
 * @param {string} encoding
 * @returns {Promise<string>}
 */
export async function encodingFor(text, encoding) {
	const name = getEncodingName(encoding);
	if (name.startsWith("UTF-")) return encoding;
	const saved = await decode(await encode(text, name), name);
	return saved === text ? encoding : UTF8;
}
