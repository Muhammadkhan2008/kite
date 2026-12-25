import { countLines } from "./changes";
import { plain, readText, writeText } from "./fileText";
import findEdit, { closestLines } from "./findEdit";
import { isSecretPath } from "./secrets";
import { resolvePath } from "./workspace";

/** @type {import("./tools").AgentTool} */
export default {
	name: "edit_file",
	description:
		"Replace one exact snippet in a file. old_text must match exactly once, including whitespace, unless replace_all is set. Prefer this over write_file for small changes.",
	risk: "edit",
	parameters: {
		type: "object",
		properties: {
			path: {
				type: "string",
				description: "File path relative to the workspace root",
			},
			old_text: {
				type: "string",
				description: "Exact text to find, without line numbers",
			},
			new_text: { type: "string", description: "Replacement text" },
			replace_all: {
				type: "boolean",
				description:
					"Replace every place, for example to rename something. Default false",
			},
		},
		required: ["path", "old_text", "new_text"],
	},
	title: (args) => `Edit ${args.path}`,
	run,
};

async function run(args, { workspace, changes, report, privateFiles }) {
	const { url, relative, parts } = resolvePath(workspace, args.path);
	const text = await readText(url);
	const wanted = plain(args.old_text);
	if (!wanted) throw new Error("old_text is empty");
	const edits = findEdit(text, wanted, plain(args.new_text));
	if (!edits.length) {
		const isHidden = privateFiles && isSecretPath(relative);
		throw new Error(notFound(relative, isHidden ? "" : text, wanted));
	}
	const lineOf = ({ from }) => text.slice(0, from).split("\n").length;
	if (edits.length > 1 && !args.replace_all) {
		const lines = edits.slice(0, 20).map(lineOf).join(", ");
		throw new Error(
			`old_text matches ${edits.length} places in ${relative} (lines ${lines}). Include more surrounding lines, or set replace_all to change every one.`,
		);
	}
	const updated = applied(text, edits);
	changes?.record(url, relative, text);
	await writeText(workspace, parts, url, updated);
	changes?.wrote(url, updated);
	report?.(countLines({ before: text, after: updated }));
	if (edits.length > 1) return `Edited ${relative} in ${edits.length} places`;
	const note = edits[0].isLoose
		? ". The spaces in old_text were not the file's; new_text got the file's indentation"
		: "";
	return `Edited ${relative} at line ${lineOf(edits[0])}${note}`;
}

function applied(text, edits) {
	let result = "";
	let at = 0;
	for (const { from, to, insert } of edits) {
		result += text.slice(at, from) + insert;
		at = to;
	}
	return result + text.slice(at);
}

function notFound(relative, text, wanted) {
	const closest = closestLines(text, wanted);
	return closest
		? `old_text was not found in ${relative}. The closest lines, with their numbers:\n${closest}\nCopy the text exactly, without the numbers.`
		: `old_text was not found in ${relative}. Read the file again and copy the text exactly.`;
}
