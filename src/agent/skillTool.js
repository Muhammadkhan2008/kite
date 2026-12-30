import { loadCatalogue } from "./findTools";
import skillsOf from "./skills/index";
import own from "./skills/own";

/** @type {import("./tools").AgentTool} */
const useSkill = {
	name: "use_skill",
	description:
		"Read the instructions of a skill, by the name in your list of skills. Do it before you start a job that fits one.",
	risk: "read",
	icon: "book",
	parameters: {
		type: "object",
		properties: { name: { type: "string", description: "Name of the skill" } },
		required: ["name"],
	},
	title: ({ name }) => `Use the skill ${name}`,
	async run({ name }, { workspace, found }) {
		const skills = await skillsOf(workspace);
		const skill = skills.find((it) => it.name === name);
		if (!skill) {
			const names = skills.map((it) => it.name).join(", ");
			throw new Error(`There is no skill "${name}". There are: ${names}`);
		}
		const more = skill.folder
			? `\n\nIts folder is ${skill.folder}: files it names are there.`
			: "";
		const opened = await openTools(skill.text, workspace, found);
		return `${skill.text}${more}${opened}`;
	},
};

/** @type {import("./tools").AgentTool} */
const saveSkill = {
	name: "save_skill",
	description:
		"Keep instructions as a skill of the user, for all their projects. Only when the user asks for a skill, or asks you to remember how to do a kind of job.",
	risk: "command",
	icon: "book",
	parameters: {
		type: "object",
		properties: {
			name: { type: "string", description: "Letters, digits and -" },
			about: {
				type: "string",
				description: "One line: for which jobs it is, and what it gives",
			},
			instructions: {
				type: "string",
				description: "Markdown: steps, rules, examples",
			},
		},
		required: ["name", "about", "instructions"],
	},
	title: ({ name }) => `Save the skill ${name}`,
	async run({ name, about, instructions }) {
		const line = (text) => text.replace(/\s*\n\s*/g, " ").trim();
		const saved = own.save(
			`---\nname: ${line(name)}\ndescription: ${line(about)}\n---\n${instructions.trim()}\n`,
		);
		return `Saved. The user finds it in Settings › AI Agent › Skills, and can start a message with /${saved}.`;
	},
};

export default [useSkill, saveSkill];

/** The ready-made tools a skill names can be called right away. */
export async function openTools(text, workspace, found) {
	const { getCatalogueTool } = await loadCatalogue();
	const names = new Set(text.match(/[a-z]+(_[a-z]+)+/g));
	const tools = [...names]
		.map(getCatalogueTool)
		.filter((tool) => tool?.isFor(workspace));
	if (!tools.length) return "";
	found.add(tools);
	const list = tools.map((tool) => tool.name).join(", ");
	return `\n\nThese tools are open now, call them instead of writing the command yourself: ${list}`;
}
