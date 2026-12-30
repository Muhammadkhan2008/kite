import { runShell } from "../commandTool";
import placeOf from "../placeOf";
import { secretRefusal } from "../secrets";
import android from "./android";
import archives from "./archives";
import databases from "./databases";
import docker from "./docker";
import files from "./files";
import git from "./git";
import github from "./github";
import { checkArguments } from "./kit";
import languages from "./languages";
import media from "./media";
import network from "./network";
import node from "./node";
import packages from "./packages";
import python from "./python";
import server from "./server";
import services from "./services";
import system from "./system";
import text from "./text";
import website from "./website";
import withPrograms from "./withPrograms";

const AREAS = {
	git,
	files,
	text,
	archives,
	node,
	python,
	languages,
	website,
	databases,
	docker,
	server,
	services,
	system,
	network,
	packages,
	media,
	github,
	android,
};

export const areas = Object.keys(AREAS);

/** Every tool of the catalogue. @type {CatalogueTool[]} */
const catalogue = Object.entries(AREAS).flatMap(([area, tools]) =>
	tools.map((entry) => toAgentTool(entry, area)),
);

/**
 * @typedef {import("../tools").AgentTool & {area: string, words: string, commandOf: (args: object) => string}} CatalogueTool
 */

export default catalogue;

export function getCatalogueTool(name) {
	return catalogue.find((tool) => tool.name === name);
}

/**
 * The tools that fit some words best.
 * @param {string} query
 * @param {{workspace: object, area?: string, most?: number}} options
 */
export function findTools(query, { workspace, area, most = 12 }) {
	const wanted = wordsOf(query);
	return catalogue
		.filter((tool) => tool.isFor(workspace) && (!area || tool.area === area))
		.map((tool) => ({ tool, score: score(tool, wanted) }))
		.filter(({ score }) => score > 0 || !wanted.length)
		.sort((a, b) => b.score - a.score)
		.slice(0, most)
		.map(({ tool }) => tool);
}

function score(tool, wanted) {
	const inName = wordsOf(tool.name);
	const inWords = wordsOf(`${tool.area} ${tool.words}`);
	const inText = wordsOf(tool.description);
	let sum = 0;
	for (const word of wanted) {
		if (inName.includes(word)) sum += 5;
		else if (inWords.includes(word)) sum += 3;
		else if (inText.includes(word)) sum += 2;
		else if (inName.some((it) => it.startsWith(word))) sum += 1;
	}
	return sum;
}

function wordsOf(text) {
	const words = String(text || "").toLowerCase();
	return (words.match(/[a-z0-9+#]+/g) || [])
		.filter((word) => !COMMON.has(word))
		.map((word) => (word.length > 3 ? word.replace(/(ies|s)$/, "") : word));
}

const COMMON = new Set(
	"a an and the of to in on for with from my is are it its this that or by as be use tool tools run get how what which all".split(
		" ",
	),
);

function toAgentTool(entry, area) {
	const { name, description, params, command, reads, on, words } = entry;
	const commandOf = (args) =>
		String(command(checkArguments(params, args || {})));
	return {
		name,
		area,
		description,
		words: words || "",
		icon: "code",
		risk: reads ? "read" : "command",
		parameters: schemaOf(params),
		isFor: ({ vm, terminalPath }) =>
			on === "vm"
				? !!vm
				: on === "phone"
					? !vm && !!terminalPath
					: !!(vm || terminalPath),
		title: (args) => titleOf(name, args),
		commandOf,
		async run(args, context) {
			const checked = checkArguments(params, args);
			if (reads) await stayInside(params, checked, context);
			const script = withPrograms(String(command(checked)), {
				needs: entry.needs,
				before: entry.before,
				vm: !!context.workspace.vm,
			});
			return runShell(script, { ...context, timeout: entry.timeout });
		},
	};
}

/** What only looks is not asked about, so it looks at the project only. */
async function stayInside(params, args, { workspace, privateFiles }) {
	for (const [key, { kind }] of Object.entries(params)) {
		if (args[key] === undefined) continue;
		if (kind === "path") args[key] = await inside(args[key]);
		if (kind === "paths") args[key] = await Promise.all(args[key].map(inside));
	}

	async function inside(path) {
		const { relative, isSecret } = await placeOf(workspace, path);
		if (isSecret && privateFiles) throw new Error(secretRefusal(relative));
		return relative === "." ? "." : `./${relative}`;
	}
}

function schemaOf(params) {
	const properties = {};
	const required = [];
	for (const [key, param] of Object.entries(params)) {
		const { type, description, enum: choices, items } = param;
		properties[key] = {
			type,
			description,
			...(choices && { enum: choices }),
			...(items && { items }),
		};
		const hasDefault = param.byDefault != null && param.byDefault !== false;
		if (!param.isOptional && !hasDefault) required.push(key);
	}
	return { type: "object", properties, ...(required.length && { required }) };
}

/** "Git log: src/app.js" */
function titleOf(name, args) {
	const words = name.replaceAll("_", " ");
	const first = Object.values(args || {}).find(
		(value) => value !== true && value !== false && value !== "",
	);
	const what = first == null ? "" : `: ${String(first).split("\n")[0]}`;
	const title = words[0].toUpperCase() + words.slice(1) + what;
	return title.length > 80 ? `${title.slice(0, 79)}…` : title;
}
