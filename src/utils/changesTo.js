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

/** Formatting changes mostly spaces, so words are compared without them. */
function wordChanges(old, insert) {
	const [was, is] = [wordsOf(old), wordsOf(insert)];
	const text = ({ word }) => word;
	const diff = lineDiff(was.map(text), is.map(text), MOST_WORDS);
	if (!diff) return [{ from: 0, to: old.length, text: insert }];
	const changes = [];
	let [before, after, at] = [0, 0, 0];
	for (const { type } of diff) {
		if (type === "+") {
			const { space, word } = is[after++];
			change(at, at, space + word);
			continue;
		}
		const { space, word } = was[before++];
		if (type === "-") change(at, at + space.length + word.length, "");
		else if (space !== is[after++].space)
			change(at, at + space.length, is[after - 1].space);
		at += space.length + word.length;
	}
	return changes.map(withoutSameSpace);

	/** Another word after the same space. */
	function withoutSameSpace({ from, to, text }) {
		let same = 0;
		while (from + same < to && /\s/.test(old[from + same])) {
			if (old[from + same] !== text[same]) break;
			same++;
		}
		return { from: from + same, to, text: text.slice(same) };
	}

	function change(from, to, text) {
		const last = changes.at(-1);
		if (last?.to !== from) return changes.push({ from, to, text });
		last.to = to;
		last.text += text;
	}
}

/**
 * Words and single signs, each with the space before it. An emoji is one
 * sign, not two halves.
 */
function wordsOf(text) {
	return [...text.matchAll(/(\s*)(\w+|[^\w\s]|$)/gu)].map(
		([, space, word]) => ({ space, word }),
	);
}
