const MOST_LINES = 2000;
/** The widths to choose from; of two that fit as well the first one wins. */
const WIDTHS = [2, 4, 8, 3, 6];

/**
 * How a text is indented, or null when no line of it says so.
 * @param {Iterable<string>} lines
 * @returns {{softTab: false}|{softTab: true, tabSize: number}|null}
 */
export default function detectIndent(lines) {
	let tabs = 0;
	let spaces = 0;
	let last = 0;
	let seen = 0;
	/** How often a line stands so much further in or out than the one before. */
	const steps = new Map();
	for (const line of lines) {
		if (++seen > MOST_LINES) break;
		const indent = /^[ \t]*/.exec(line)[0];
		const text = line.slice(indent.length);
		// The stars of a comment stand one space further in.
		if (!text || text.startsWith("*")) continue;
		if (indent.startsWith("\t")) tabs++;
		else if (indent.length > 1) spaces++;
		const width = indent.includes("\t") ? 0 : indent.length;
		const step = Math.abs(width - last);
		if (step > 1) steps.set(step, (steps.get(step) || 0) + 1);
		last = width;
	}
	if (tabs && tabs >= spaces) return { softTab: false };
	if (!spaces) return null;
	const tabSize = widthOf(steps);
	return tabSize ? { softTab: true, tabSize } : null;
}

function widthOf(steps) {
	const count = (width) => steps.get(width) || 0;
	const best = WIDTHS.reduce((a, b) => (count(b) > count(a) ? b : a));
	// Two levels at once are four spaces too, but four are never half of one.
	if (best === 4 && count(2) >= count(4) / 2) return 2;
	return count(best) ? best : 0;
}
