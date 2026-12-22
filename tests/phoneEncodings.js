import { initEncodings } from "utils/encodings";

const NAMES = ["UTF-8", "UTF-16LE", "ISO-8859-1", "windows-1252"];
const NOT_IN_WINDOWS_1252 = [0x81, 0x8d, 0x8f, 0x90, 0x9d];

/**
 * Text decoding and encoding as Android does it: what an encoding cannot tell
 * becomes "\uFFFD" when it is read and "?" when it is written.
 */
export default function phoneEncodings() {
	globalThis.Bridge = {
		exec(success, fail, service, action, args) {
			if (action === "decode") success(decode(...args));
			else if (action === "encode") success(encode(...args).buffer);
			else success(Object.fromEntries(NAMES.map(entry)));
		},
	};
	return initEncodings();
}

function entry(name) {
	const aliases = name === "UTF-8" ? ["utf8"] : [];
	return [name, { name, label: name, aliases }];
}

function decode(buffer, charset) {
	const bytes = new Uint8Array(buffer);
	if (charset.startsWith("UTF-")) return new TextDecoder(charset).decode(bytes);
	return Array.from(bytes, (byte) => letters(charset)[byte]).join("");
}

function encode(text, charset) {
	if (charset === "UTF-8") return new TextEncoder().encode(text);
	const table = letters(charset);
	return Uint8Array.from(text, (letter) => {
		const byte = table.indexOf(letter);
		return byte < 0 ? 63 : byte;
	});
}

function letters(charset) {
	return Array.from({ length: 256 }, (_, byte) => {
		if (charset === "ISO-8859-1") return String.fromCharCode(byte);
		if (NOT_IN_WINDOWS_1252.includes(byte)) return "\uFFFD";
		return new TextDecoder("windows-1252").decode(new Uint8Array([byte]));
	});
}
