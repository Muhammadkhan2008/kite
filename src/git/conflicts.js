import { quote, run } from "./repo";
import shell, { git } from "./shell";

/** What the two sides did, when this side still has the file. */
const HAS = {
	ours: ["UU", "AA", "UD", "AU"],
	theirs: ["UU", "AA", "DU", "UA"],
};

/** @param {"ours"|"theirs"} side */
export function hasFile({ sides }, side) {
	return HAS[side].includes(sides);
}

/**
 * Settles whole files with the version of one side. Where that side deleted
 * the file, it is deleted.
 * @param {string} root
 * @param {import("./status").GitFile[]} files
 * @param {"ours"|"theirs"} side
 */
export async function takeSide(root, files, side) {
	const kept = files.filter((file) => hasFile(file, side)).map(pathOf);
	const gone = files.filter((file) => !hasFile(file, side)).map(pathOf);
	const commands = [];
	if (kept.length) {
		commands.push(git("checkout", "-q", `--${side}`, "--", ...kept));
		commands.push(git("add", "--", ...kept));
	}
	if (gone.length) commands.push(git("rm", "-q", "-f", "--", ...gone));
	await run(root, commands.join(" && "));
}

/** The line of the first conflict in a file, from 1; 0 when there is none. */
export async function firstMark(root, path) {
	const [{ out }] = await shell(root, [
		`grep -anm1 -E '^<<<<<<<( |$)' -- ${quote(path)}`,
	]);
	return Number.parseInt(out, 10) || 0;
}

/** Goes on with a rebase; its next commit can have conflicts as well. */
export function continueRebase(root) {
	return run(root, git("rebase", "--continue"));
}

function pathOf(file) {
	return file.path;
}
