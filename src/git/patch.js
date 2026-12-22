/**
 * @typedef {object} Hunk
 * @property {string} header the "@@ … @@" line
 * @property {string[]} lines with their first character (+, -, space or \)
 */

/**
 * Splits the diff of one file into parts that can be staged on their own.
 * @param {string} text output of `git diff` for one path
 * @returns {{head: string, hunks: Hunk[], binary: boolean}}
 */
export function parsePatch(text) {
	const lines = text.split("\n");
	if (lines[lines.length - 1] === "") lines.pop();
	const head = [];
	const hunks = [];
	for (const line of lines) {
		if (line.startsWith("@@ ")) hunks.push({ header: line, lines: [] });
		else if (hunks.length) hunks[hunks.length - 1].lines.push(line);
		else head.push(line);
	}
	return {
		head: head.join("\n"),
		hunks,
		binary: /^(Binary files |GIT binary patch)/m.test(head.join("\n")),
	};
}

/**
 * A patch with only one part of the file's changes, for `git apply`.
 * @param {string} head
 * @param {Hunk} hunk
 */
export function onePart(head, hunk) {
	return `${[head, hunk.header, ...hunk.lines].join("\n")}\n`;
}

/** Added and removed lines, for the numbers next to a file. */
export function countPatch(hunks) {
	let added = 0;
	let removed = 0;
	for (const { lines } of hunks) {
		for (const line of lines) {
			if (line[0] === "+") added++;
			else if (line[0] === "-") removed++;
		}
	}
	return { added, removed };
}
