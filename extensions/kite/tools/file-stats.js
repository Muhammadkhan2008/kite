// File Stats: lines, words, characters and reading time for the file or the selection.
import { activeView, selectionOrDocument } from "builtins/editorUtils";

const ID = "kite.tools.stats";
const WORD = /[\p{L}\p{M}\p{N}_'’-]+/gu;
const COMMENT = /^\s*(\/\/|#|\/\*|\*|<!--|--)/;
const WORDS_PER_MINUTE = 220;

if (window.acode) {
	acode.setPluginInit(ID, () => {
		acode.addCommand({
			name: "kite-file-stats",
			description: "File stats: lines, words, characters",
			requiresView: false,
			exec: show,
		});
	});
	acode.setPluginUnmount(ID, () => acode.removeCommand("kite-file-stats"));
}

function show() {
	const view = activeView();
	if (!view) return;
	const { text, isSelection } = selectionOrDocument(view);
	acode.alert(
		isSelection ? "Selection" : editorManager.activeFile.filename,
		`<table style="width:100%;border-collapse:collapse">${Object.entries(
			count(text),
		)
			.map(([label, value]) => row(label, value))
			.join("")}</table>`,
	);
}

function count(text) {
	// A final newline ends the last line; it does not start a new one
	// (same count as `wc -l` plus a last line without a newline).
	const lines = text ? text.replace(/\r?\n$/, "").split(/\r?\n/) : [];
	const blank = lines.filter((line) => !line.trim()).length;
	const comments = lines.filter((line) => COMMENT.test(line)).length;
	const words = text.match(WORD)?.length || 0;
	return {
		Lines: lines.length,
		"Code lines": lines.length - blank - comments,
		"Comment lines": comments,
		"Blank lines": blank,
		Words: words,
		Characters: text.length,
		"Without spaces": text.replace(/\s/g, "").length,
		"Size (bytes)": new Blob([text]).size,
		"Longest line": lines.reduce((most, it) => Math.max(most, it.length), 0),
		"Reading time (min)": Math.max(1, Math.round(words / WORDS_PER_MINUTE)),
	};
}

function row(label, value) {
	return `<tr><td style="padding:4px 12px 4px 0;color:var(--secondary-text-color)">${label}</td><td style="text-align:right"><b>${value.toLocaleString()}</b></td></tr>`;
}
