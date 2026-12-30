import fsOperation from "fileSystem";
import Url from "utils/Url";
import { readText } from "../fileText";
import frontMatter from "../frontMatter";
import placeOf from "../placeOf";
import { wordsOf } from "./fitting";
import own from "./own";

/** Where projects keep skills for coding agents. */
const FOLDERS = [
	".kite/skills",
	".claude/skills",
	".agents/skills",
	".cursor/skills",
];
const FILE = "SKILL.md";
const MOST = 40;
const MOST_TEXT = 40_000;

/**
 * Instructions for one kind of job, which the model reads when it does that
 * job.
 * @typedef {object} Skill
 * @property {string} name
 * @property {string} about when to use it
 * @property {string} text
 * @property {string[]} [words] in a message of the user they call for it
 * @property {boolean} [isForVm] only of use on a cloud VM
 * @property {"kite"|"user"|"project"} from
 * @property {string} [folder] of a project's skill, with more files in it
 */

/**
 * The skills of a chat: the project's, the user's, then Kite's. The first of
 * a name counts, so a project can replace one of Kite's.
 * @param {{url: string}} [workspace]
 * @returns {Promise<Skill[]>}
 */
export default async function skillsOf(workspace) {
	const [ofProject, ofKite] = await Promise.all([
		workspace ? inProject(workspace) : [],
		builtIn(),
	]);
	const all = [...ofProject, ...own.list(), ...ofKite];
	return all.filter(
		({ name, from }, index) =>
			all.findIndex((it) => it.name === name) === index &&
			(from === "project" || !own.isOff(name)),
	);
}

/** @returns {Promise<Skill[]>} */
export async function builtIn() {
	return (await import(/* webpackChunkName: "agentSkills" */ "./builtin/index"))
		.default;
}

/** The names for the system prompt. */
export function skillNames(skills) {
	if (!skills.length) return "";
	const lines = skills.map(({ name, about }) => `- ${name}: ${about}`);
	return `Skills: instructions for one kind of job, with the tools for it. When a task fits one or more, call use_skill for each before anything else, then follow them. Not needed for small questions.\n${lines.join("\n")}`;
}

async function inProject(workspace) {
	const lists = await Promise.all(
		FOLDERS.map(async (folder) => {
			const entries = await fsOperation(Url.join(workspace.url, folder))
				.lsDir()
				.catch(() => []);
			return entries
				.filter(({ isDirectory }) => isDirectory)
				.map(({ name }) => `${folder}/${name}`);
		}),
	);
	const folders = lists.flat().slice(0, MOST);
	const skills = await Promise.all(
		folders.map((folder) => read(workspace, folder)),
	);
	return skills.filter(Boolean);
}

async function read(workspace, folder) {
	try {
		const { url } = await placeOf(workspace, `${folder}/${FILE}`);
		const { body, field } = frontMatter(await readText(url));
		if (!body) return null;
		return {
			name: field("name") || folder.split("/").pop(),
			about: field("description") || body.split("\n", 1)[0].slice(0, 120),
			text: body.slice(0, MOST_TEXT),
			words: wordsOf(field("words")),
			from: "project",
			folder,
		};
	} catch {
		// A folder without a SKILL.md is no skill.
		return null;
	}
}
