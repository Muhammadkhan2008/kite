const AREAS =
	"git, files, text, archives, node, python, languages, website, databases, docker, server, services, system, network, packages, media, github, android";
/** Tools of the catalogue the model is told about at the same time. */
const MOST = 40;

/** @type {import("./tools").AgentTool} */
export default {
	name: "find_tools",
	description: `Find ready-made tools for a job. There are hundreds more than the ones you see: ${AREAS}. Say in a few words what you want to do, and the tools that fit become yours to call. They are safer and shorter than writing the shell command yourself. Look here before you use run_command for something common.`,
	risk: "read",
	icon: "search",
	parameters: {
		type: "object",
		properties: {
			query: {
				type: "string",
				description:
					'What you want to do, like "postgres tables" or "resize image"',
			},
			area: {
				type: "string",
				enum: AREAS.split(", "),
				description: "Only this area. With an empty query it lists all of it",
			},
		},
		required: ["query"],
	},
	title: ({ query, area }) => `Find tools: ${query || area || "all"}`,
	isFor: ({ vm, terminalPath }) => !!(vm || terminalPath),
	run,
};

/** Loads the catalogue, which stays out of the app's start. */
export function loadCatalogue() {
	return import(/* webpackChunkName: "agentCatalogue" */ "./catalogue/index");
}

/**
 * The tools a chat found, the newest last. The oldest leave when there are
 * too many for the model.
 */
export class FoundTools {
	#tools = new Map();

	get list() {
		return [...this.#tools.values()];
	}

	add(tools) {
		for (const tool of tools) {
			this.#tools.delete(tool.name);
			this.#tools.set(tool.name, tool);
		}
		for (const name of [...this.#tools.keys()].slice(0, -MOST)) {
			this.#tools.delete(name);
		}
	}

	/** Also one it did not look for: models remember names from before. */
	async get(name, workspace) {
		if (this.#tools.has(name)) return this.#tools.get(name);
		const { getCatalogueTool } = await loadCatalogue();
		const tool = getCatalogueTool(name);
		if (!tool?.isFor(workspace)) return undefined;
		this.add([tool]);
		return tool;
	}

	clear() {
		this.#tools.clear();
	}
}

async function run({ query, area }, { workspace, found }) {
	const { default: catalogue, findTools } = await loadCatalogue();
	const most = query?.trim() ? 12 : MOST;
	const tools = findTools(query, { workspace, area, most });
	if (!tools.length) {
		return `No ready-made tool fits "${query}". Use run_command, or look with other words. Areas: ${AREAS}.`;
	}
	found.add(tools);
	const lines = tools.map(({ name, description }) => `${name}: ${description}`);
	const count = catalogue.filter((tool) => tool.isFor(workspace)).length;
	return `You can call these now (${tools.length} of ${count}):\n${lines.join("\n")}`;
}
