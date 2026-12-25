import changesTo from "utils/changesTo";

/**
 * A transaction that gives a document another text. The cursor stays at the
 * word it was on, and what did not change keeps its folds and marks.
 * @param {import("@codemirror/state").EditorState} state
 * @param {string} text
 */
export default function replaceText(state, text) {
	const changes = state.changes(changesTo(state.doc, text));
	return { changes, selection: state.selection.map(changes, 1) };
}
