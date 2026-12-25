import { isSecretPath } from "agent/secrets";
import { isFresh, namesOf, PLAIN } from "./repo";
import shell, { git } from "./shell";

const MOST_FILES = 40;
/** Enough to say what a commit does; a longer diff only costs time. */
const MOST_TEXT = 24_000;
const LEAST_PER_FILE = 600;
/** Bytes that one character can take. */
const WIDEST = 4;

/**
 * What the next commit holds, as text for a model. A secret file is only
 * named: its content never leaves the phone.
 * @param {{root: string, staged: import("./status").GitFile[], changes: import("./status").GitFile[]}} state
 * @param {number} [mostText] characters of the whole diff
 * @returns {Promise<{files: string, diff: string, earlier: string}>}
 * earlier: the titles of the latest commits
 */
export default async function pending(
	{ root, staged, changes },
	mostText = MOST_TEXT,
) {
	const isStaged = staged.length > 0;
	const files = isStaged ? staged : changes;
	const shown = files
		.filter(({ path, from }) => !isSecretPath(path) && !isSecretPath(from))
		.slice(0, MOST_FILES);
	const share = Math.floor(mostText / (shown.length || 1));
	const room = Math.min(mostText / 4, Math.max(LEAST_PER_FILE, share));
	const bytes = room * WIDEST;
	const [log, ...diffs] = await shell(root, [
		git("log", "-n8", "--format=%s"),
		...shown.map((file) => `${diffOf(file, isStaged)} | head -c ${bytes}`),
	]);
	return {
		files: files
			.map((it) => nameOf(it) + (shown.includes(it) ? "" : " (not shown)"))
			.join("\n"),
		diff: diffs.map(({ out }) => shorten(out.trimEnd(), room)).join("\n"),
		earlier: log.code ? "" : log.out.trim(),
	};
}

function diffOf(file, isStaged) {
	if (isFresh(file)) {
		return git("diff", ...PLAIN, "--no-index", "--", "/dev/null", file.path);
	}
	const args = isStaged ? ["--cached"] : [];
	return git("diff", ...PLAIN, ...args, "--", ...namesOf(file));
}

function shorten(text, room) {
	return text.length > room
		? `${text.slice(0, room)}\n… (the rest of this file's changes is not shown)`
		: text;
}

function nameOf({ letter, from, path }) {
	const kind = { "?": "new", A: "new", D: "deleted", R: "renamed" }[letter];
	return `${kind || "changed"}: ${from ? `${from} -> ` : ""}${path}`;
}
