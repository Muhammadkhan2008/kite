import lineDiff from "./lineDiff";

const MOST_LINES = 2000;
const MOST_WORDS = 1000;

/**
 * The small changes that turn a document into a text. The cursor, folds and
 * the place on the screen stay, which they do not when all of it is replaced.
 * @param {import("@codemirror/state").Text} doc
 * @param {string} text
 * @returns {{from: number, to: number, insert: string}[]}
 */
export default function changesTo(doc, text) {
	const before = linesOf(doc.toString());
	const after = linesOf(text.replace(/\r\n?/g, "\n"));
	const changes = [];
	let [line, next, at] = [0, 0, 0];
	for (const { isSame, removed, added } of blocksOf(before, after)) {
		const old = before.slice(line, line + removed);
		const lines = after.slice(next, next + added);
		if (isSame) {
			for (const [index, it] of old.entries()) change(it, lines[index]);
		} else {
			change(old.join(""), lines.join(""));
		}
		line += removed;
		next += added;
	}
	return changes;

	function change(old, insert) {
		if (old !== insert) {
			for (const { from, to, text } of wordChanges(old, insert))
				changes.push({ from: at + from, to: at + to, insert: text });
		}
		at += old.length;
	}
}

/** Each line with its line break. */
function linesOf(text) {
	return text.match(/[^\n]*\n|[^\n]+$/g) || [];
}

/**
 * How many lines go and come, one block after the other. A line that is only
 * indented in another way counts as the same.
 */
function blocksOf(before, after) {
	const trim = (line) => line.trim();
	const diff = lineDiff(before.map(trim), after.map(trim), MOST_LINES);
	if (!diff) {
		return [{ isSame: false, removed: before.length, added: after.length }];
	}
	const blocks = [];
	for (const { type } of diff) {
		const isSame = type === " ";
		if (blocks.at(-1)?.isSame !== isSame)
			blocks.push({ isSame, removed: 0, added: 0 });
		if (type !== "+") blocks.at(-1).removed++;
		if (type !== "-") blocks.at(-1).added++;
	}
	return blocks;
}

function wordChanges(old, insert) {
	const diff = lineDiff(wordsOf(old), wordsOf(insert), MOST_WORDS);
	if (!diff) return [{ from: 0, to: old.length, text: insert }];
	const changes = [];
	let at = 0;
	let isOpen = false;
	for (const { type, text } of diff) {
		if (type !== " " && !isOpen) changes.push({ from: at, to: at, text: "" });
		isOpen = type !== " ";
		if (type === "+") changes.at(-1).text += text;
		else at += text.length;
		if (type === "-") changes.at(-1).to = at;
	}
	return changes;
}

/** Words, spaces and single signs. An emoji is one sign, not two halves. */
function wordsOf(text) {
	return text.match(/\w+|\s+|[^\w\s]/gu) || [];
}
