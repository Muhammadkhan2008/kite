import pending from "git/pending";
import { overview } from "git/repo";

/** Characters of the diff; a long file is cut and says so. */
const MOST_TEXT = 48_000;

/** @type {import("./tools").AgentTool} */
export default {
	name: "get_changes",
	description:
		"What changed in the project's Git repository since the last commit: branch, files and their diff, staged and not staged apart. Runs nothing and changes nothing. Use it to review work, to describe it or to see what somebody changed.",
	risk: "read",
	isFor: (workspace) => !!workspace.terminalPath,
	parameters: { type: "object", properties: {} },
	title: () => "Look at the changes",
	run,
};

async function run(args, { workspace }) {
	if (globalThis.Terminal?.isInstalled && !(await Terminal.isInstalled())) {
		throw new Error(
			"Git needs the Alpine terminal, which is not set up yet. run_command sets it up.",
		);
	}
	const state = await overview(workspace.terminalPath);
	if (!state) return `"${workspace.name}" is not a Git repository.`;
	const { root, prefix, branch, staged, changes, conflicts } = state;
	const parts = [`Branch: ${branch || "none (detached)"}`];
	if (prefix) {
		parts.push(
			`Paths here start at the repository's root. The workspace is its folder ${prefix}`,
		);
	}
	if (conflicts.length) {
		parts.push(`Conflicts:\n${conflicts.map((it) => it.path).join("\n")}`);
	}
	if (staged.length) {
		const next = await pending({ root, staged, changes: [] }, MOST_TEXT);
		parts.push(section("Staged for the next commit", next));
	}
	if (changes.length) {
		const rest = await pending({ root, staged: [], changes }, MOST_TEXT);
		parts.push(section("Not staged", rest));
	}
	const isClean = !staged.length && !changes.length && !conflicts.length;
	if (isClean) parts.push("No changes since the last commit.");
	return parts.join("\n\n");
}

function section(title, { files, diff }) {
	return `${title}:\n${files}\n\n${diff}`.trimEnd();
}
