import type { Text } from "@codemirror/state";

interface Range {
	from: number;
	to: number;
}

/** Lines that Git left undecided, with its marks around both versions. */
export interface Conflict extends Range {
	current: Range;
	incoming: Range;
	/** What Git calls the two sides, such as the name of a branch. */
	names: { current: string; incoming: string };
}

const MARK = /^(<{7}|\|{7}|={7}|>{7})(?: (.*))?$/;

export default function findConflicts(doc: Text): Conflict[] {
	const found: Conflict[] = [];
	let open: { from: number; name: string; current: Range } | null = null;
	let isFirstDone = false;
	let middle = -1;
	let next = 0;
	for (const line of doc.iterLines()) {
		const from = next;
		next = Math.min(from + line.length + 1, doc.length);
		const [, mark, name = ""] = MARK.exec(line) || [];
		if (mark?.startsWith("<")) {
			open = { from, name, current: { from: next, to: next } };
			isFirstDone = false;
			middle = -1;
		} else if (mark && open) {
			// "|||||||" starts what both sides had before, in Git's diff3 style.
			if (!isFirstDone) open.current.to = from;
			isFirstDone = true;
			if (mark.startsWith("=") && middle < 0) middle = next;
			if (!mark.startsWith(">")) continue;
			if (middle >= 0) {
				found.push({
					from: open.from,
					to: next,
					current: open.current,
					incoming: { from: middle, to: from },
					names: { current: open.name, incoming: name },
				});
			}
			open = null;
		}
	}
	return found;
}

/** Whether a line in this part of the text is one of Git's marks. */
export function hasMark(doc: Text, from: number, to: number): boolean {
	const last = doc.lineAt(to).number;
	for (let number = doc.lineAt(from).number; number <= last; number++) {
		if (MARK.test(doc.line(number).text)) return true;
	}
	return false;
}
