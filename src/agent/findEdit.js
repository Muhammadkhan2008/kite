/**
 * @typedef {object} Edit
 * @property {number} from
 * @property {number} to
 * @property {string} insert
 * @property {boolean} [isLoose] the spaces of the old text were not the file's
 */

/** The most lines shown of the place that was probably meant. */
const MOST_SHOWN = 30;

/**
 * Where a model's old text stands in a file, and what goes there. Models drop
 * spaces at the end of a line, change the indentation, or copy the line
 * numbers of read_file. When only one place can be meant, that one counts, and
 * the new text gets the file's own indentation.
 * @param {string} text the file
 * @param {string} wanted the old text
 * @param {string} replacement
 * @returns {Edit[]} one for each place; more than one only for exact text
 */
export default function findEdit(text, wanted, replacement) {
	const exact = placesOf(text, wanted, replacement);
	if (exact.length) return exact;
	const plain = withoutNumbers(wanted);
	if (plain !== wanted) {
		return findEdit(text, plain, withoutNumbers(replacement));
	}
	return byLines(text.split("\n"), wanted, replacement);
}

/**
 * The part of the file that looks most like the old text, with line numbers,
 * so that the model can correct itself without reading the file again.
 * @returns {string} "" when nothing looks like it
 */
export function closestLines(text, wanted) {
	const lines = text.split("\n");
	const searched = withoutNumbers(wanted).split("\n");
	const telling = searched
		.map((line, index) => ({ code: line.trim(), index }))
		.filter(({ code }) => code.length > 3)
		.sort((a, b) => b.code.length - a.code.length);
	for (const { code, index } of telling) {
		const at = lines.findIndex((line) => line.includes(code));
		if (at < 0) continue;
		const from = Math.max(0, at - Math.min(index, MOST_SHOWN / 2) - 1);
		const most = Math.min(MOST_SHOWN, searched.length + 2);
		return lines
			.slice(from, from + most)
			.map((line, offset) => `${from + offset + 1}\t${line}`)
			.join("\n");
	}
	return "";
}

function placesOf(text, wanted, insert) {
	const places = [];
	let from = text.indexOf(wanted);
	while (from >= 0) {
		places.push({ from, to: from + wanted.length, insert });
		from = text.indexOf(wanted, from + wanted.length);
	}
	return places;
}

/** Whole lines that are the same but for the spaces around them. */
function byLines(lines, wanted, replacement) {
	const old = wanted.split("\n");
	const fresh = replacement.split("\n");
	while (old.length && !old[0].trim()) {
		old.shift();
		if (!fresh[0]?.trim()) fresh.shift();
	}
	while (old.length && !old.at(-1).trim()) {
		old.pop();
		if (!fresh.at(-1)?.trim()) fresh.pop();
	}
	if (!old.length) return [];
	const starts = [];
	for (let start = 0; start + old.length <= lines.length; start++) {
		if (old.every((line, i) => line.trim() === lines[start + i].trim())) {
			starts.push(start);
		}
	}
	if (starts.length !== 1) return [];
	const [start] = starts;
	const found = lines.slice(start, start + old.length);
	const indents = indentsOf(old, found);
	if (!indents) return [];
	const from = lines.slice(0, start).join("\n").length + (start ? 1 : 0);
	return [
		{
			from,
			to: from + found.join("\n").length,
			insert: fresh.map((line) => indented(line, indents)).join("\n"),
			isLoose: true,
		},
	];
}

/**
 * Which indentation of the file stands for which one of the old text, or null
 * when one stands for two: then nobody knows where a new line belongs.
 */
function indentsOf(old, found) {
	const indents = new Map();
	for (const [index, line] of old.entries()) {
		if (!line.trim()) continue;
		const own = indentOf(found[index]);
		const known = indents.get(indentOf(line));
		if (known !== undefined && known !== own) return null;
		indents.set(indentOf(line), own);
	}
	if (!indents.has("")) indents.set("", "");
	return indents;
}

function indented(line, indents) {
	const indent = indentOf(line);
	const code = line.slice(indent.length);
	if (!code) return "";
	if (indents.has(indent)) return indents.get(indent) + code;
	const known = [...indents.keys()]
		.filter((it) => indent.startsWith(it))
		.sort((a, b) => b.length - a.length);
	if (!known.length) return line;
	const [nearest, below] = known;
	const deeper = indent.slice(nearest.length);
	return indents.get(nearest) + stepsOf(deeper, nearest, below, indents) + code;
}

/** Deeper than any known line: the same steps, in the file's own way. */
function stepsOf(deeper, nearest, below, indents) {
	if (below === undefined) return deeper;
	const step = nearest.slice(below.length);
	const count = deeper.length / step.length;
	const own = indents.get(nearest).slice(indents.get(below).length);
	return Number.isInteger(count) && deeper === step.repeat(count)
		? own.repeat(count)
		: deeper;
}

function indentOf(line) {
	return /^[ \t]*/.exec(line)[0];
}

/** read_file puts "12<tab>" before each line. */
function withoutNumbers(text) {
	const lines = text.split("\n");
	const isNumbered = lines.every((line) => !line || /^\s*\d+\t/.test(line));
	return isNumbered && text
		? lines.map((line) => line.replace(/^\s*\d+\t/, "")).join("\n")
		: text;
}
