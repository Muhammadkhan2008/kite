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

export function replaceRange(view, from, to, insert) {
	view.dispatch({
		changes: { from, to, insert },
		selection: { anchor: from, head: from + insert.length },
		scrollIntoView: true,
	});
	view.focus();
}

export function insertAtCursor(view, text) {
	const { from, to } = view.state.selection.main;
	view.dispatch({
		changes: { from, to, insert: text },
		selection: { anchor: from + text.length },
		scrollIntoView: true,
	});
	view.focus();
}

/**
 * Applies a text transform to the selection, or the whole file.
 * @param {(text: string) => string} transform
 */
export function transformSelection(transform) {
	const view = activeView();
	if (!view) return false;
	const { from, to, text } = selectionOrDocument(view);
	try {
		const result = transform(text);
		if (typeof result === "string" && result !== text) {
			replaceRange(view, from, to, result);
		}
	} catch (error) {
		toast(error.message || String(error));
	}
	return true;
}

/** Applies a transform to each line of the selection, or of the whole file. */
export function transformLines(transform) {
	return transformSelection((text) => transform(text.split("\n")).join("\n"));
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
