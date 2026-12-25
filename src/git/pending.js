import { isSecretPath } from "agent/secrets";
import { isFresh, namesOf, PLAIN } from "./repo";
import shell, { git } from "./shell";

/** Enough to say what a commit does; a longer diff only costs time. */
const MOST_FILES = 40;
const MOST_TEXT = 24_000;
const LEAST_PER_FILE = 600;
const MOST_PER_FILE = 6000;

/**
 * What the next commit holds, as text for a model. A secret file is only
 * named: its content never leaves the phone.
 * @param {{root: string, staged: import("./status").GitFile[], changes: import("./status").GitFile[]}} state
 * @returns {Promise<{files: string, diff: string, earlier: string}>}
 * earlier: the titles of the latest commits
 */
export default async function pending({ root, staged, changes }) {
	const isStaged = staged.length > 0;
	const files = isStaged ? staged : changes;
	const shown = files
		.filter(({ path, from }) => !isSecretPath(path) && !isSecretPath(from))
		.slice(0, MOST_FILES);
	const room = Math.min(
		MOST_PER_FILE,
		Math.max(LEAST_PER_FILE, Math.floor(MOST_TEXT / (shown.length || 1))),
	);
	const [log, ...diffs] = await shell(root, [
		git("log", "-n8", "--format=%s"),
		...shown.map((file) => `${diffOf(file, isStaged)} | head -c ${room}`),
	]);
	return {
		files: files.map(nameOf).join("\n"),
		diff: diffs.map(({ out }) => out.trimEnd()).join("\n"),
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

function nameOf({ letter, from, path }) {
	const kind = { "?": "new", A: "new", D: "deleted", R: "renamed" }[letter];
	return `${kind || "changed"}: ${from ? `${from} -> ` : ""}${path}`;
}
