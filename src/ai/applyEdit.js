/**
 * Puts the new code in the place of the old one. The file may have changed
 * since it was read: the old code is then looked for, and never guessed.
 * @param {import("@codemirror/view").EditorView} view
 * @param {ReturnType<typeof import("./editRange").default>} range
 * @param {string} code
 * @returns {boolean} false when the old code is not there any more
 */
export default function applyEdit(view, range, code) {
	const { doc } = view.state;
	const at = placeOf(doc, range);
	if (at < 0) return false;
	const { from, to, insert } = smallest(range.text, code);
	view.dispatch({
		changes: { from: at + from, to: at + to, insert },
		// At the start of a change: the end of a long line would scroll the
		// code to the side.
		selection: { anchor: at + from + (range.text ? 0 : insert.length) },
		userEvent: "ai.edit",
		scrollIntoView: true,
	});
	return true;
}

/** Room for what was typed elsewhere in the file. */
const AROUND = 80;

function placeOf(doc, { doc: old, from, to, text }) {
	if (doc.eq(old)) return from;
	const now = doc.toString();
	// Code that is there twice, and an empty place, are known by what is
	// around them.
	const before = old.sliceString(Math.max(0, from - AROUND), from);
	const around = before + text + old.sliceString(to, to + AROUND);
	const exact = only(now, around);
	if (exact >= 0) return exact + before.length;
	return text.trim() ? only(now, text) : -1;
}

/** Where a text stands when it is there just once, else -1. */
function only(all, text) {
	const at = all.indexOf(text);
	return at >= 0 && all.indexOf(text, at + 1) < 0 ? at : -1;
}

/** Only what differs, so that the cursors and folds around it stay. */
function smallest(before, after) {
	const most = Math.min(before.length, after.length);
	let start = 0;
	while (start < most && before[start] === after[start]) start++;
	let end = 0;
	while (end < most - start && before.at(-1 - end) === after.at(-1 - end))
		end++;
	return {
		from: start,
		to: before.length - end,
		insert: after.slice(start, after.length - end),
	};
}
