import lineDiff from "utils/lineDiff";

/** Files bigger than this are changed without an undo copy. */
const MAX_UNDO_SIZE = 2 * 1024 * 1024;
const CONTEXT = 3;

let counter = 0;

/**
 * @typedef {object} FileChange
 * @property {string} url
 * @property {string} path relative to the project
 * @property {string|null} before content before the agent's first change (null: did not exist)
 * @property {string|null} after content after its last change (null: deleted)
 * @property {"windows"|"unix"} [eol] line breaks of a deleted file
 * @property {boolean} canUndo false for folders and very large files
 * @property {"pending"|"kept"|"undone"} state
 */

/**
 * Every file one agent task changed, with what it held before, so the user
 * can review the diff and keep or undo each file (Cursor-style). Edits are
 * applied at once; undo restores the first "before".
 */
export default class ChangeSet {
	id = `changes-${Date.now().toString(36)}-${++counter}`;
	/** @type {Map<string, FileChange>} */
	#files = new Map();

	/** A change set that toJSON() wrote. */
	static from({ id, files }) {
		const changes = new ChangeSet();
		changes.id = id;
		for (const file of files) changes.#files.set(file.url, { ...file });
		return changes;
	}

	toJSON() {
		return { id: this.id, files: [...this.#files.values()] };
	}

	/**
	 * Notes what a file held before the agent touched it. Only the first
	 * call per file counts, so undo goes back to the start of the task.
	 * @param {string} url
	 * @param {string} path
	 * @param {string|null} before
	 * @param {{folder?: boolean, eol?: "windows"|"unix"}} [options]
	 */
	record(url, path, before, { folder = false, eol } = {}) {
		const known = this.#files.get(url);
		if (known && known.state === "pending") return;
		const tooBig = typeof before === "string" && before.length > MAX_UNDO_SIZE;
		this.#files.set(url, {
			url,
			path,
			before: tooBig ? null : before,
			after: before,
			eol,
			canUndo: !folder && !tooBig,
			state: "pending",
		});
	}

	/** @param {string} url @param {string|null} after null when deleted */
	wrote(url, after) {
		const file = this.#files.get(url);
		if (file) file.after = after;
	}

	/** @returns {FileChange[]} files whose content really changed */
	get files() {
		return [...this.#files.values()].filter(
			(file) => file.before !== file.after || !file.canUndo,
		);
	}

	get pending() {
		return this.files.filter((file) => file.state === "pending");
	}

	get(url) {
		return this.#files.get(url) || null;
	}

	/** Totals for the card head. */
	stats() {
		let added = 0;
		let removed = 0;
		for (const file of this.files) {
			const counts = countLines(file);
			added += counts.added;
			removed += counts.removed;
		}
		return { files: this.files.length, added, removed };
	}

	keep(url) {
		const file = this.#files.get(url);
		if (file?.state === "pending") file.state = "kept";
	}

	/**
	 * Puts a file back as it was before the task.
	 * @param {string} url
	 * @param {{read: (url: string) => Promise<string|null>, write: (file: FileChange, text: string) => Promise<void>, remove: (file: FileChange) => Promise<void>}} io
	 * @param {{force?: boolean, kept?: boolean}} [options] force: undo even if
	 * the file was changed again after the agent; kept: also after Keep
	 * @returns {Promise<{ok: true}|{ok: false, reason: "conflict"|"no-undo"|"done", message: string}>}
	 */
	async undo(url, io, { force = false, kept = false } = {}) {
		const file = this.#files.get(url);
		const isOpen =
			file?.state === "pending" || (kept && file?.state === "kept");
		if (!isOpen) {
			return { ok: false, reason: "done", message: "Already decided" };
		}
		if (!file.canUndo) {
			return {
				ok: false,
				reason: "no-undo",
				message: `${file.path} cannot be undone (a folder or a very large file).`,
			};
		}
		const now = await io.read(url);
		if (!force && now !== file.after) {
			return {
				ok: false,
				reason: "conflict",
				message: `${file.path} changed after the agent edited it. Undo would also remove those changes.`,
			};
		}
		if (file.before === null) await io.remove(file);
		else await io.write(file, file.before);
		file.state = "undone";
		return { ok: true };
	}
}

/**
 * Line diff of a change as hunks with a few lines of context.
 * @param {string|null} before
 * @param {string|null} after
 * @returns {{tooLarge: boolean, hunks: Array<{header: string, lines: Array<{type: " "|"+"|"-", text: string}>}>}}
 */
export function diffLines(before, after) {
	const a = splitLines(before);
	const b = splitLines(after);
	const ops = lineDiff(a, b);
	if (!ops) {
		return {
			tooLarge: true,
			hunks: [
				{
					header: `@@ whole file (${b.length} lines) @@`,
					lines: b.map((text) => ({ type: "+", text })),
				},
			],
		};
	}
	return { tooLarge: false, hunks: toHunks(ops) };
}

/** Added and removed line counts of one file. */
export function countLines(file) {
	let added = 0;
	let removed = 0;
	for (const hunk of diffLines(file.before, file.after).hunks) {
		for (const line of hunk.lines) {
			if (line.type === "+") added++;
			else if (line.type === "-") removed++;
		}
	}
	return { added, removed };
}

function splitLines(text) {
	if (text === null || text === undefined || text === "") return [];
	const lines = String(text).split("\n");
	if (lines[lines.length - 1] === "") lines.pop();
	return lines;
}

function toHunks(ops) {
	const hunks = [];
	let i = 0;
	while (i < ops.length) {
		if (ops[i].type === " ") {
			i++;
			continue;
		}
		let from = Math.max(0, i - CONTEXT);
		if (hunks.length && from <= hunks[hunks.length - 1].end) {
			from = hunks[hunks.length - 1].end;
		}
		let end = i;
		let quiet = 0;
		while (end < ops.length && quiet <= CONTEXT * 2) {
			quiet = ops[end].type === " " ? quiet + 1 : 0;
			end++;
		}
		end = Math.min(ops.length, end - Math.max(0, quiet - CONTEXT));
		const last = hunks[hunks.length - 1];
		if (last && from <= last.end) {
			last.ops.push(...ops.slice(last.end, end));
			last.end = end;
		} else {
			hunks.push({ start: from, end, ops: ops.slice(from, end) });
		}
		i = end;
	}
	return hunks.map(({ ops: lines }) => {
		const first = lines[0];
		const oldCount = lines.filter((op) => op.type !== "+").length;
		const newCount = lines.filter((op) => op.type !== "-").length;
		return {
			header: `@@ -${first.aLine},${oldCount} +${first.bLine},${newCount} @@`,
			lines: lines.map(({ type, text }) => ({ type, text })),
		};
	});
}
