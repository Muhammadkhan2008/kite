/**
 * @typedef {object} GitFile
 * @property {string} path relative to the repository's top folder
 * @property {string} [from] the old name of a renamed file
 * @property {"M"|"A"|"D"|"R"|"T"|"U"|"?"} letter
 * @property {string} [sides] of a conflict: what each side did, such as "UU"
 */

/**
 * @typedef {object} GitStatus
 * @property {string} branch "" when no branch is checked out (detached)
 * @property {string} commit short id, "" before the first commit
 * @property {string} upstream
 * @property {number} ahead
 * @property {number} behind
 * @property {GitFile[]} conflicts
 * @property {GitFile[]} staged
 * @property {GitFile[]} changes also untracked files
 */

/**
 * Reads `git status --porcelain=v2 --branch -z`.
 * @param {string} text
 * @returns {GitStatus}
 */
export default function parseStatus(text) {
	const status = {
		branch: "",
		commit: "",
		upstream: "",
		ahead: 0,
		behind: 0,
		conflicts: [],
		staged: [],
		changes: [],
	};
	const parts = text.split("\0").values();
	for (const entry of parts) {
		if (entry.startsWith("# ")) header(status, entry.slice(2));
		else if (entry.startsWith("? ")) {
			status.changes.push({ path: entry.slice(2), letter: "?" });
		} else if (entry.startsWith("u ")) {
			status.conflicts.push({
				path: fields(entry, 10),
				letter: "U",
				sides: entry.slice(2, 4),
			});
		} else if (entry.startsWith("1 ")) {
			change(status, entry, { path: fields(entry, 8) });
		} else if (entry.startsWith("2 ")) {
			change(status, entry, {
				path: fields(entry, 9),
				from: parts.next().value,
			});
		}
	}
	return status;
}

function header(status, line) {
	const [name, ...rest] = line.split(" ");
	const value = rest.join(" ");
	if (name === "branch.head") {
		status.branch = value === "(detached)" ? "" : value;
	} else if (name === "branch.oid") {
		status.commit = value === "(initial)" ? "" : value.slice(0, 7);
	} else if (name === "branch.upstream") status.upstream = value;
	else if (name === "branch.ab") {
		const [ahead, behind] = value.split(" ").map(Number);
		status.ahead = ahead;
		status.behind = Math.abs(behind);
	}
}

function change(status, entry, file) {
	const [staged, changed] = entry.slice(2, 4);
	if (staged !== ".") {
		status.staged.push({ ...file, letter: letter(staged) });
	}
	if (changed !== ".") {
		status.changes.push({ path: file.path, letter: letter(changed) });
	}
}

/** The path is the rest after `count` fields and may hold spaces. */
function fields(entry, count) {
	return entry.split(" ").slice(count).join(" ");
}

function letter(code) {
	return code === "C" ? "A" : code;
}
