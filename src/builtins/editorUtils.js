import toast from "components/toast";

/**
 * Helpers shared by built-in extensions and AI actions to read and change the
 * active CodeMirror document.
 */

export function activeView() {
	const file = editorManager.activeFile;
	if (!file || file.type !== "editor") {
		toast("Open a file in the editor first");
		return null;
	}
	return editorManager.editor;
}

/**
 * The selected text, or the whole document when nothing is selected.
 * @param {import("@codemirror/view").EditorView} view
 */
export function selectionOrDocument(view) {
	const { from, to } = view.state.selection.main;
	if (from !== to) {
		return { from, to, text: view.state.sliceDoc(from, to), isSelection: true };
	}
	const length = view.state.doc.length;
	return {
		from: 0,
		to: length,
		text: view.state.sliceDoc(0, length),
		isSelection: false,
	};
}

export function selectedText(view) {
	const { from, to } = view.state.selection.main;
	return view.state.sliceDoc(from, to);
}

/** Puts a text in the place of another one and selects it. */
export function replaceRange(view, from, to, insert) {
	change(view, from, to, insert, true);
}

export function insertAtCursor(view, text) {
	const { from, to } = view.state.selection.main;
	change(view, from, to, text, false);
}

/**
 * Applies a text transform to the selection, or the whole file.
 * @param {(text: string) => string} transform
 */
export function transformSelection(transform) {
	const view = activeView();
	if (view) transformRange(view, selectionOrDocument(view), transform);
}

/**
 * Applies a text transform to the selection, or the word at the cursor.
 * @param {(text: string) => string} transform
 */
export function transformWord(transform) {
	const view = activeView();
	if (!view) return;
	const { main } = view.state.selection;
	const range = main.empty ? view.state.wordAt(main.head) : main;
	if (!range) return toast("Put the cursor on a word, or select some text");
	transformRange(view, range, transform);
}

/**
 * Applies a transform to all lines the selection touches, or to the whole
 * file. The line break at the end stays: it does not begin another line.
 * @param {(lines: string[], tabSize: number) => string[]} transform
 */
export function transformLines(transform) {
	const view = activeView();
	if (!view) return;
	const { doc, tabSize, selection } = view.state;
	const { from, to } = selection.main.empty
		? { from: 0, to: doc.length }
		: selection.main;
	const last = doc.lineAt(to);
	const range = {
		from: doc.lineAt(from).from,
		to: to === last.from && to > from ? to - 1 : last.to,
	};
	transformRange(view, range, (text) =>
		transform(text.split("\n"), tabSize).join("\n"),
	);
}

export function gotoLine(view, lineNumber) {
	const line = view.state.doc.line(
		Math.max(1, Math.min(lineNumber, view.state.doc.lines)),
	);
	view.dispatch({ selection: { anchor: line.from }, scrollIntoView: true });
	view.focus();
}

export function activeLanguage() {
	const file = editorManager.activeFile;
	const name = file?.filename || "";
	const extension = name.includes(".") ? name.split(".").pop() : "";
	return { filename: name, extension, mode: file?.currentMode || extension };
}

export async function copyText(text) {
	if (globalThis.Bridge?.clipboard) Bridge.clipboard.copy(text);
	else await navigator.clipboard?.writeText(text);
	toast("Copied to clipboard");
}

function transformRange(view, { from, to }, transform) {
	const text = view.state.sliceDoc(from, to);
	try {
		const result = transform(text);
		if (result !== text) replaceRange(view, from, to, result);
	} catch (error) {
		toast(error.message || String(error));
	}
}

function change(view, from, to, insert, select) {
	if (view.state.readOnly) return toast("This file is read-only");
	// Windows line breaks count as one place in the editor.
	const text = view.state.toText(insert);
	const end = from + text.length;
	view.dispatch({
		changes: { from, to, insert: text },
		selection: { anchor: select ? from : end, head: end },
		scrollIntoView: true,
	});
	view.focus();
}
