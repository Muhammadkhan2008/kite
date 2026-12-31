import agentWorkspace from "agent/agentWorkspace";
import skillsOf from "agent/skills/index";
import { getWorkspace } from "agent/workspace";
import connectors from "connectors/index";
import confirm from "dialogs/confirm";
import settings from "lib/settings";
import outsideTools from "mcp/index";
import servers from "mcp/servers";

const ABOUT = 200;
const string = (description) => ({ type: "string", description });
const NOTHING =
	"The user connected no service yet. They can in Kite: Settings › AI Agent › Connectors (Supabase, GitHub, Vercel and others), or Outside tools for any MCP server.";

/**
 * What the user connected and taught Kite, for the agents in the terminal:
 * the same services, MCP servers and skills Kite's own agent has. Kite does
 * the request, so an agent never sees a token.
 * @type {import("./tools").BridgeTool[]}
 */
export default [
	{
		name: "list_connectors",
		description:
			"The user's own accounts and MCP servers connected in Kite (Supabase, GitHub, Vercel, Stripe, …) and their tools. Look here first when the user names a service or asks for a database, a deploy or a repository. With service you get how to call each of its tools.",
		input: { service: string("Name of one service, for all details") },
		run: listConnectors,
	},
	{
		name: "use_connector",
		description:
			"Call a tool of a connected service, by its name from list_connectors. It works in the user's real account. Kite adds the login: never ask the user for a token.",
		input: {
			tool: string("Name of the tool, from list_connectors"),
			arguments: { type: "object", description: "What the tool asks for" },
		},
		required: ["tool"],
		changes: true,
		run: useConnector,
	},
	{
		name: "list_skills",
		description:
			"Instructions for kinds of jobs (website, landing page, API, database, Android app, the user's own ones), kept in Kite. Look here before a bigger job.",
		input: {},
		async run() {
			const skills = await skillsOf(await project());
			return skills.map(({ name, about }) => `- ${name}: ${about}`).join("\n");
		},
	},
	{
		name: "use_skill",
		description: "Read the instructions of a skill, by its name.",
		input: { name: string("Name of the skill") },
		required: ["name"],
		async run({ name }) {
			const workspace = await project();
			const skill = (await skillsOf(workspace)).find((it) => it.name === name);
			if (!skill) throw new Error(`There is no skill "${name}".`);
			const folder = skill.folder
				? `\n\nIts folder is ${skill.folder} in ${workspace.terminalPath || workspace.name}.`
				: "";
			return `${skill.text}${folder}\n\nTools it names that you do not have belong to Kite's own agent: do the same with your commands.`;
		},
	},
];

/** Nothing when the user closed it: Kite's and the user's skills remain. */
function project() {
	return getWorkspace().catch(() => undefined);
}

/** Names of the services an agent can use, without asking them anything. */
export function connectedNames() {
	const names = [
		...connectors.list().map(({ name }) => name),
		...servers.list().flatMap((it) => (it.enabled ? [it.name] : [])),
	];
	return [...new Set(names)];
}

async function listConnectors({ service }) {
	if (!connectedNames().length) return NOTHING;
	const { groups, news } = await services();
	const wanted = String(service || "").toLowerCase();
	const shown = [...groups].filter(
		([name]) => !wanted || name.toLowerCase().includes(wanted),
	);
	if (!shown.length && !news.length) {
		return `"${service}" is not connected. Connected: ${connectedNames().join(", ")}. The user can add it in Kite: Settings › AI Agent › Connectors.`;
	}
	const parts = shown.map(([name, tools]) =>
		[`${name}:`, ...tools.map((tool) => line(tool, wanted))].join("\n"),
	);
	return [...parts, ...news].join("\n\n");
}

function line({ name, description, parameters }, isWhole) {
	const about = description.replace(/^\[[^\]]*\] /, "");
	return isWhole
		? `- ${name}: ${about}\n  arguments: ${JSON.stringify(parameters)}`
		: `- ${name}: ${about.split("\n", 1)[0].slice(0, ABOUT)}`;
}

async function useConnector({ tool: name, arguments: args = {} }, caller) {
	const { groups, news } = await services();
	for (const [service, tools] of groups) {
		const tool = tools.find((it) => it.name === name);
		if (!tool) continue;
		await allow(service, caller);
		const { signal } = new AbortController();
		return tool.run(typeof args === "string" ? JSON.parse(args) : args, {
			signal,
		});
	}
	throw new Error(
		[`There is no tool "${name}". See list_connectors.`, ...news].join("\n"),
	);
}

/** The tools of each service, and what went wrong with some. */
async function services() {
	const news = [];
	const { signal } = new AbortController();
	const fromServers = await outsideTools(
		// The same as Kite's agent has, so both share a running server.
		await agentWorkspace().catch(() => ({ terminalPath: "/public" })),
		signal,
		(server, text) => news.push(`${server}: ${text}`),
	);
	const groups = new Map();
	for (const tool of [...connectors.tools(), ...fromServers]) {
		const [, service] = /^\[([^\]]*)\]/.exec(tool.description);
		groups.set(service, [...(groups.get(service) || []), tool]);
	}
	return { groups, news };
}

/**
 * The first time an agent uses a service the user is asked, then never again:
 * a package from the internet runs in the terminal too, and it must not reach
 * the user's accounts without a word.
 */
async function allow(service, caller) {
	const known = settings.value.ai?.terminalServices || [];
	const key = `${caller}:${service}`;
	if (known.includes(key)) return;
	const who =
		caller === "inside" ? "agents in the terminal" : "the connected app";
	const yes = await confirm(
		`Let ${who} use ${service}?`,
		`They can read and change things in your ${service} account, like Kite's own agent. They never see your token. Kite asks this once.`,
	);
	if (!yes) {
		throw new Error(
			`The user did not allow ${service}. Do not retry it; ask them first.`,
		);
	}
	await remember([...known, key]);
}

/** Forgets what the other app may use: a new one is asked about again. */
export function forgetOutside() {
	const known = settings.value.ai?.terminalServices || [];
	return remember(known.filter((key) => !key.startsWith("outside:")));
}

function remember(terminalServices) {
	settings.value.ai = { ...settings.value.ai, terminalServices };
	return settings.update(false);
}
