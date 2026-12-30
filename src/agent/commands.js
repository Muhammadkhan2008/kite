import fsOperation from "fileSystem";
import Url from "utils/Url";
import { readText } from "./fileText";
import frontMatter from "./frontMatter";
import placeOf from "./placeOf";
import skillsOf from "./skills/index";
import { COMMIT, CONFLICTS, EXPLAIN, FIX, REVIEW, RULES, TESTS } from "./tasks";

/** Where projects keep prompts for coding agents, the first one counts. */
const FOLDERS = [
	".kite/commands",
	".claude/commands",
	".cursor/commands",
	".github/prompts",
];
const FILE = /^([\w:.-]+?)(\.prompt)?\.md$/i;
const TYPED = /^\/([\w:.-]+)(?:\s+([\s\S]*))?$/;
const MOST_COMMANDS = 60;
const MOST_TEXT = 20_000;
/** @type {Command[]} */
const OWN = [
	{ name: "review", about: "Check my changes", text: REVIEW },
	{ name: "fix", about: "Fix what is broken", text: FIX },
	{ name: "tests", about: "Write and run tests", text: TESTS },
	{ name: "explain", about: "Explain the code", text: EXPLAIN },
	{ name: "commit", about: "Commit my changes", text: COMMIT },
	{ name: "conflicts", about: "Resolve merge conflicts", text: CONFLICTS },
	{ name: "rules", about: "Write AGENTS.md", text: RULES },
];

/**
 * The tasks a message can start with "/" and a name: those of the project,
 * then Kite's own, then the skills. A project can replace one of Kite's.
 * @typedef {{name: string, about: string, text: string, folder?: string}} Command
 * @param {{url: string}} workspace
 * @returns {Promise<Command[]>}
 */
export default async function commandsOf(workspace) {
	const lists = await Promise.all(
		FOLDERS.map((folder) => inFolder(workspace, folder)),
	);
	const all = [
		...lists.flat().slice(0, MOST_COMMANDS),
		...OWN,
		...(await skillsOf(workspace)),
	];
	return all.filter(
		({ name }, index) => all.findIndex((it) => it.name === name) === index,
	);
}

/**
 * What the model reads for a message such as "/review src/app.js". Any other
 * message stays as it is, also one that starts with a path.
 * @param {string} message
 * @param {{url: string}} workspace
 */
export async function withCommand(message, workspace) {
	const [, name, words = ""] = TYPED.exec(message.trim()) || [];
	if (!name) return message;
	const command = (await commandsOf(workspace)).find((it) => it.name === name);
	return command ? fill(command.text, words.trim()) : message;
}

/** $ARGUMENTS is everything after the name, $1 the first word of it. */
function fill(text, words) {
	const parts = words.split(/\s+/);
	const filled = text.replace(/\$(ARGUMENTS|[1-9])\b/g, (_, which) =>
		which === "ARGUMENTS" ? words : (parts[which - 1] ?? ""),
	);
	return filled === text && words ? `${text}\n\n${words}` : filled;
}

async function inFolder(workspace, folder) {
	const entries = await fsOperation(Url.join(workspace.url, folder))
		.lsDir()
		.catch(() => []);
	const names = entries.map(({ name }) => name).filter((it) => FILE.test(it));
	const commands = await Promise.all(
		names
			.sort()
			.slice(0, MOST_COMMANDS)
			.map((name) => read(workspace, folder, name)),
	);
	return commands.filter(Boolean);
}

async function read(workspace, folder, file) {
	try {
		const { url } = await placeOf(workspace, `${folder}/${file}`);
		const { body, field } = frontMatter(await readText(url));
		if (!body) return null;
		return {
			name: FILE.exec(file)[1],
			about: field("description") || body.split("\n", 1)[0].slice(0, 80),
			text: body.slice(0, MOST_TEXT),
			folder,
		};
	} catch (error) {
		console.error(`Could not read the command ${file}`, error);
		return null;
	}
}
