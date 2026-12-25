import { getScrollPosition, getSelection } from "cm/editorUtils";

/**
 * Where a file is read: its cursor and how far it is scrolled. The active file
 * is asked in the editor, the others keep it from when their tab was left.
 * @param {import("./editorFile").default} file
 */
export default function filePlace(file) {
	const { editor, activeFile } = editorManager;
	const isShown = !!file.loaded && activeFile?.id === file.id;
	return {
		cursorPos: cursorOf(selectionOf(file, isShown && editor)),
		...(isShown
			? getScrollPosition(editor)
			: {
					scrollTop: numberOr0(file.lastScrollTop),
					scrollLeft: numberOr0(file.lastScrollLeft),
				}),
	};
}

function selectionOf(file, editor) {
	if (!file.loaded && file.restoredSelection) return file.restoredSelection;
	return editor ? getSelection(editor) : file.session?.selection || null;
}

/** A selection comes back as a cursor at its end. */
function cursorOf(selection) {
	if (!selection?.ranges?.length) return null;
	const main = selection.ranges[selection.mainIndex] || selection.ranges[0];
	const cursor = Math.max(0, (main.to ?? main.from ?? 0) | 0);
	return { ranges: [{ from: cursor, to: cursor }], mainIndex: 0 };
}

function numberOr0(value) {
	return typeof value === "number" ? value : 0;
}
