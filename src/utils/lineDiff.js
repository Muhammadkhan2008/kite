/** Above this many edit steps the two are called different. */
const MAX_DIFF_STEPS = 4000;

/**
 * Myers' O(ND) diff of two lists of lines or words.
 * @param {string[]} a
 * @param {string[]} b
 * @param {number} [steps] a search that needs more is given up
 * @returns {{type: " "|"+"|"-", text: string, aLine: number, bLine: number}[]|null}
 */
export default function lineDiff(a, b, steps = MAX_DIFF_STEPS) {
	// Common head and tail make the search much smaller.
	let start = 0;
	while (start < a.length && start < b.length && a[start] === b[start]) start++;
	let endA = a.length;
	let endB = b.length;
	while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
		endA--;
		endB--;
	}
	const middle = search(a.slice(start, endA), b.slice(start, endB), steps);
	if (!middle) return null;
	const same = (text) => ({ type: " ", text });
	const ops = a.slice(0, start).map(same);
	for (const op of middle) ops.push(op);
	for (let i = endA; i < a.length; i++) ops.push(same(a[i]));
	let aLine = 1;
	let bLine = 1;
	for (const op of ops) {
		op.aLine = aLine;
		op.bLine = bLine;
		if (op.type !== "+") aLine++;
		if (op.type !== "-") bLine++;
	}
	return ops;
}

function search(a, b, steps) {
	const n = a.length;
	const m = b.length;
	const limit = Math.min(n + m, steps);
	/** How far each diagonal came, diagonal 0 in the middle. */
	const reached = new Int32Array(2 * limit + 3);
	const zero = limit + 1;
	const trace = [];
	for (let d = 0; d <= limit; d++) {
		trace.push(reached.slice(zero - d, zero + d + 1));
		for (let k = -d; k <= d; k += 2) {
			let x = goesDown(k, d, reached, zero)
				? reached[zero + k + 1]
				: reached[zero + k - 1] + 1;
			while (x < n && x - k < m && a[x] === b[x - k]) x++;
			reached[zero + k] = x;
			if (x >= n && x - k >= m) return walkBack(a, b, trace);
		}
	}
	return null;
}

function goesDown(k, d, reached, zero) {
	return k === -d || (k !== d && reached[zero + k - 1] < reached[zero + k + 1]);
}

function walkBack(a, b, trace) {
	const ops = [];
	let x = a.length;
	let y = b.length;
	for (let d = trace.length - 1; d > 0; d--) {
		const k = x - y;
		const down = goesDown(k, d, trace[d], d);
		const from = trace[d][d + (down ? k + 1 : k - 1)];
		const next = down ? from : from + 1;
		while (x > next) {
			ops.push({ type: " ", text: a[--x] });
			y--;
		}
		ops.push(down ? { type: "+", text: b[--y] } : { type: "-", text: a[--x] });
	}
	while (x > 0) ops.push({ type: " ", text: a[--x] });
	return ops.reverse();
}
