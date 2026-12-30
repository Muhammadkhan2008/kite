import { stripAnsi } from "lib/alpine";

/**
 * Reads what a command on a VM sends. Between its output come notes of
 * Kite's own script: they stand between zero bytes and start with a word
 * nobody can guess. Zero bytes alone only say that the connection lives.
 * @param {string} word
 * @param {(note: string) => void} onNote
 * @returns {(base64: string) => string} the output in it
 */
export default function outputReader(word, onNote) {
	const decoder = new TextDecoder();
	let held = "";
	return (base64) => {
		const bytes = Uint8Array.from(atob(base64), (it) => it.charCodeAt(0));
		const parts = (held + decoder.decode(bytes, { stream: true })).split("\0");
		const last = parts.pop();
		// It may be the start of a note whose rest is still on its way.
		const isOpen = parts.length && word.startsWith(last.slice(0, word.length));
		held = isOpen ? `\0${last}` : "";
		const output = parts.filter((part) => {
			const isNote = part.startsWith(word);
			if (isNote) onNote(part.slice(word.length));
			return !isNote;
		});
		if (!isOpen) output.push(last);
		return stripAnsi(output.join(""));
	};
}
