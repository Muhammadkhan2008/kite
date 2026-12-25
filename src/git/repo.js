import shell, { git } from "./shell";
import parseStatus from "./status";

const TRASH = "kite-discarded";
/** Looking into a submodule would run what its own settings name. */
const OUTSIDE = "--ignore-submodules=dirty";
/** Git's own text, not that of a program the repository names. */
export const PLAIN = ["--no-ext-diff", "--no-textconv", OUTSIDE];

/**
 * Looks at the project's repository.
 * @param {string} folder the project's path inside Alpine
 * @returns {Promise<null | (import("./status").GitStatus & {root: string, prefix: string, busy: ""|"merge"|"rebase", message: string, discarded: boolean})>}
 * `message`: what Git suggests for the commit that ends a merge;
 * `discarded`: undoDiscard() has something to put back; null when the folder is not in a Git repository
 */
export async function overview(folder) {
	const [top, prefix, state, dir, merge] = await shell(folder, [
		git("rev-parse", "--show-toplevel"),
		git("rev-parse", "--show-prefix"),
		git("status", "--porcelain=v2", "--branch", "-uall", OUTSIDE, "-z"),
		`cd "$(${git("rev-parse", "--absolute-git-dir")})" && ls -d MERGE_HEAD rebase-merge rebase-apply ${TRASH} 2>/dev/null; true`,
		`cd "$(${git("rev-parse", "--absolute-git-dir")})" && [ -f MERGE_HEAD ] && grep -v "^#" MERGE_MSG; true`,
	]);
	if (top.code) {
		if (/not a git repository/i.test(top.err)) return null;
		throw gitError(top);
	}
	if (state.code) throw gitError(state);
	return {
		...parseStatus(state.out),
		root: line(top.out),
		prefix: line(prefix.out),
		busy: /rebase/.test(dir.out)
			? "rebase"
			: dir.out.includes("MERGE_HEAD")
				? "merge"
				: "",
		message: merge.out.trim(),
		discarded: dir.out.includes(TRASH),
	};
}

/** Makes the folder a repository, with `main` as its first branch. */
export function init(folder) {
	return run(folder, git("init", "-q", "-b", "main"));
}

export function stage(root, paths) {
	return run(root, git("add", "-A", "--", ...paths));
}

export function unstage(root, paths) {
	return run(root, git("reset", "-q", "--", ...paths));
}

/** The diff of one file. `staged` compares with the last commit. */
export async function diff(root, file, staged) {
	if (isFresh(file)) {
		// Exit code 1 only means "they differ" here.
		const [result] = await shell(root, [
			git("diff", ...PLAIN, "--no-index", "--", "/dev/null", file.path),
		]);
		if (result.code > 1) throw gitError(result);
		return result.out;
	}
	const args = ["diff", ...PLAIN, ...(staged ? ["--cached"] : [])];
	return run(root, git(...args, "--", ...namesOf(file)));
}

/**
 * Applies one part of a file's changes.
 * @param {string} root
 * @param {string} patch see onePart()
 * @param {"stage"|"unstage"|"discard"} action
 */
export function applyPart(root, patch, action) {
	const args = {
		stage: ["--cached"],
		unstage: ["--cached", "--reverse"],
		discard: ["--reverse"],
	}[action];
	return run(root, git("apply", "--whitespace=nowarn", ...args, "-"), {
		input: patch,
	});
}

/**
 * Throws away the changes of files that are not staged. Their text is copied
 * into the .git folder first, so the last discard can be undone.
 * @param {string} root
 * @param {import("./status").GitFile[]} files
 */
export async function discard(root, files) {
	const fresh = files.filter(isFresh);
	const known = files.filter((file) => !isFresh(file));
	const names = files.map((file) => quote(file.path)).join(" ");
	const trash = `"$(${git("rev-parse", "--absolute-git-dir")})/${TRASH}"`;
	await run(
		root,
		[
			`D=${trash} && rm -rf "$D" && mkdir -p "$D"`,
			`for f in ${names}; do if [ -f "$f" ]; then mkdir -p "$D/$(dirname "$f")" && cp -p "$f" "$D/$f" || exit 1; fi; done`,
			known.length && git("checkout", "-q", "--", ...known.map(pathOf)),
			fresh.length && `rm -f -- ${fresh.map((f) => quote(f.path)).join(" ")}`,
		]
			.filter(Boolean)
			.join(" && "),
	);
}

/** Puts back what the last discard() took away. */
export function undoDiscard(root) {
	return run(
		root,
		`D="$(${git("rev-parse", "--absolute-git-dir")})/${TRASH}" && [ -d "$D" ] && cp -Rp "$D/." . && rm -rf "$D"`,
	);
}

export async function commit(root, message) {
	await run(root, git("commit", "-q", "-F", "-"), { input: message });
}

export async function identity(root) {
	const [name, email] = await shell(root, [
		git("config", "user.name"),
		git("config", "user.email"),
	]);
	return { name: line(name.out), email: line(email.out) };
}

export async function setIdentity(root, name, email) {
	await run(root, git("config", "--global", "user.name", name));
	await run(root, git("config", "--global", "user.email", email));
}

export async function branches(root) {
	const format = "--format=%(refname:short)";
	return lines(await run(root, git("for-each-ref", format, "refs/heads")));
}

export function switchTo(root, branch, create = false) {
	return run(root, git("switch", "-q", ...(create ? ["-c"] : []), branch));
}

/** The latest commits, newest first. */
export async function history(root, count = 40) {
	const [result] = await shell(root, [
		git("log", `-n${count}`, "--format=%h%x00%an%x00%ar%x00%s"),
	]);
	if (result.code) return [];
	return lines(result.out).map((entry) => {
		const [id, author, when, title] = entry.split("\0");
		return { id, author, when, title };
	});
}

export function show(root, id) {
	return run(root, git("show", ...PLAIN, "--stat", "--patch", id));
}

/** @param {"ff-only"|"merge"|"rebase"} how */
export function pull(root, how = "ff-only") {
	const flag = { "ff-only": "--ff-only", merge: "--no-rebase", rebase: "-r" };
	return run(root, `timeout 180 ${git("pull", "-q", flag[how])}`);
}

/** Pushes the branch, and links it to origin the first time. */
export function push(root, upstream) {
	const target = upstream ? [] : ["-u", "origin", "HEAD"];
	return run(root, `timeout 180 ${git("push", "-q", ...target)}`);
}

export function abort(root, busy) {
	return run(root, git(busy, "--abort"));
}

/** Files that still hold conflict marks, so they are not resolved yet. */
export async function unresolved(root, paths) {
	const names = paths.map(quote).join(" ");
	const [result] = await shell(root, [
		`grep -lE '^(<<<<<<<|>>>>>>>)( |$)' -- ${names} /dev/null`,
	]);
	return lines(result.out);
}

/** Git does not know this file yet. */
export function isFresh(file) {
	return file.letter === "?";
}

/** A renamed file is two paths for Git: the old one and the new one. */
export function namesOf(file) {
	return [file.from, file.path].filter(Boolean);
}

/** Runs one command and returns what it wrote, or throws a gitError(). */
export async function run(folder, command, options) {
	const [result] = await shell(folder, [command], options);
	if (result.code) throw gitError(result);
	return result.out;
}

/** Git's own words, with a code for the cases Kite can help with. */
export function gitError({ code, err, out }) {
	const text = err || out.trim() || `Git stopped with exit code ${code}`;
	const known = [
		["conflict", /^CONFLICT |could not apply|fix conflicts/im],
		["identity", /tell me who you are|unable to auto-detect email/i],
		["diverged", /not possible to fast-forward|divergent branches/i],
		["behind", /\[rejected\]|fetch first|non-fast-forward/i],
		[
			"sign-in",
			/could not read (username|password)|authentication failed|permission denied \(publickey|terminal prompts disabled/i,
		],
		["no-remote", /no configured push|'origin' does not appear|no remote/i],
	].find(([, pattern]) => pattern.test(`${err}\n${out}`));
	const error = new Error(
		code === 124 ? "The server did not answer in 3 minutes." : text,
	);
	error.code = code === 124 ? "timeout" : known?.[0] || "git";
	return error;
}

function pathOf(file) {
	return file.path;
}

/** A path for a command other than Git's. */
export function quote(value) {
	// "./" keeps a name that starts with "-" from being read as an option.
	return `'./${String(value).replaceAll("'", `'\\''`)}'`;
}

function line(text) {
	return text.replace(/\n$/, "");
}

function lines(text) {
	return text.split("\n").filter(Boolean);
}
