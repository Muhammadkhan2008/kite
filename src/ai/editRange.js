/** Files up to this many lines are edited as a whole. */
const WHOLE = 300;
/** Lines on each side of the cursor in a longer file. */
const AROUND = 90;
/** How far a part may grow to end at an empty line. */
const GROW = 40;

/**
 * The lines an instruction is about: those that are selected, the whole file,
 * or in a long file those around the cursor.
 * @param {import("@codemirror/state").EditorState} state
 * @param {boolean} [atCursor] new code at the cursor, nothing to replace
 */
export default function editRange({ doc, selection }, atCursor = false) {
	const { from, to, head, empty } = selection.main;
	if (atCursor || !doc.toString().trim()) {
		return part(doc, head, head, "New code at the cursor");
	}
	if (!empty) {
		const first = doc.lineAt(from);
		const end = doc.lineAt(to);
		// A selection down to the start of a line does not mean that line.
		const last = to === end.from && to > from ? doc.lineAt(to - 1) : end;
		return part(doc, first.from, last.to, linesLabel(first, last));
	}
	if (doc.lines <= WHOLE) return part(doc, 0, doc.length, "The whole file");
	const { number } = doc.lineAt(head);
	const first = edge(doc, Math.max(1, number - AROUND), -1);
	const last = edge(doc, Math.min(doc.lines, number + AROUND), 1);
	return part(doc, first.from, last.to, linesLabel(first, last));
}

function part(doc, from, to, label) {
	return { from, to, text: doc.sliceString(from, to), label, doc };
}

function linesLabel(first, last) {
	return first.number === last.number
		? `Line ${first.number}`
		: `Lines ${first.number}–${last.number}`;
}

/** The next empty line in this direction, so that no function is cut. */
function edge(doc, number, step) {
	for (let i = 0; i < GROW; i++) {
		const next = number + i * step;
		if (next <= 1 || next >= doc.lines)
			return doc.line(step < 0 ? 1 : doc.lines);
		if (!doc.line(next).text.trim()) return doc.line(next);
	}
	return doc.line(number);
}
