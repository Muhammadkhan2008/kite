import agentTool from "./agentTool";
import Connection from "./connection";
import servers from "./servers";

const MOST_TOOLS = 80;
const WAITING =
	"The task waits for it to start. The first time, it may have to be downloaded.";
/** A list of tools is asked for again after this. */
const FRESH = 5 * 60_000;
/** After a failure a server is left alone, so not every message waits for it. */
const REST = 2 * 60_000;
/** A program nobody used for this long is stopped: a phone has little memory. */
const IDLE = 10 * 60_000;
/** After this the user is told what the task waits for. */
const PATIENCE = 4000;

/** Open conversations by configuration. */
const pool = new Map();
/** How many tools there were when the user was last told of too many. */
let toldOf = 0;

/**
 * The tools of every server that is switched on, as tools of the agent. A
 * server that fails is reported and left out; the task goes on without it.
 * @param {{terminalPath: string|null}} workspace
 * @param {AbortSignal} signal
 * @param {(server: string, news: string) => void} tell
 * @returns {Promise<import("agent/tools").AgentTool[]>}
 */
export default async function outsideTools(workspace, signal, tell) {
	const wanted = servers.list().filter(({ enabled }) => enabled);
	const keys = new Set(wanted.map((server) => keyOf(server, workspace)));
	for (const key of [...pool.keys()]) if (!keys.has(key)) close(key);
	const lists = await Promise.all(
		wanted.map(async (server) => {
			const entry = open(server, workspace);
			if (Date.now() < entry.restUntil) return [];
			const slow = setTimeout(() => tell(server.name, WAITING), PATIENCE);
			try {
				const found = await listed(entry, signal);
				return found.map((tool) => ({ server, tool, entry }));
			} catch (error) {
				if (!signal?.aborted) {
					entry.restUntil = Date.now() + REST;
					tell(server.name, error.message);
				}
				return [];
			} finally {
				clearTimeout(slow);
			}
		}),
	);
	const names = new Set();
	const found = lists.flat();
	if (found.length > MOST_TOOLS && found.length !== toldOf) {
		toldOf = found.length;
		tell(
			found[MOST_TOOLS].server.name,
			`Only the first ${MOST_TOOLS} of ${found.length} outside tools are used, because models get lost with more. Switch off servers you do not need.`,
		);
	}
	return found.slice(0, MOST_TOOLS).map(({ server, tool, entry }) =>
		agentTool(server, tool, names, (args, stop) => {
			keepAwake(entry);
			return entry.connection.call(tool.name, args, stop);
		}),
	);
}

/** What a server offers now, for the settings. */
export async function lookAt(server, workspace, signal) {
	close(keyOf(server, workspace));
	const tools = await listed(open(server, workspace), signal);
	return tools.map(({ name, title, description }) => ({
		name: title || name,
		description: description || "",
	}));
}

/** Ends every conversation; the next task starts them again. */
export function closeAll() {
	for (const key of [...pool.keys()]) close(key);
}

function open(server, workspace) {
	const key = keyOf(server, workspace);
	let entry = pool.get(key);
	if (!entry) {
		// Programs run on the phone, also while the agent works on a VM.
		const folder = workspace.terminalPath || (workspace.vm ? "/root" : null);
		const connection = new Connection(filledIn(server, folder), folder);
		entry = { server, connection, tools: null, listedAt: 0, restUntil: 0 };
		pool.set(key, entry);
	}
	keepAwake(entry);
	return entry;
}

function keepAwake(entry) {
	clearTimeout(entry.timer);
	if (entry.server.command) {
		entry.timer = setTimeout(() => entry.connection.close(), IDLE);
	}
}

function close(key) {
	const entry = pool.get(key);
	if (!entry) return;
	clearTimeout(entry.timer);
	entry.connection.close();
	pool.delete(key);
}

async function listed(entry, signal) {
	const { connection, tools, listedAt } = entry;
	if (tools && !connection.stale && Date.now() - listedAt < FRESH) return tools;
	entry.tools = await connection.tools(signal);
	entry.listedAt = Date.now();
	return entry.tools;
}

/** A program works in the project's folder, so each project has its own. */
function keyOf({ enabled, ...server }, workspace) {
	return JSON.stringify([server, server.command && workspace.terminalPath]);
}

/** Editors write the project's folder as ${workspaceFolder}. */
function filledIn(server, folder) {
	if (!server.command || !folder) return server;
	const fill = (text) => text.replaceAll("${workspaceFolder}", folder);
	const env = Object.entries(server.env || {}).map(([name, it]) => [
		name,
		fill(it),
	]);
	return {
		...server,
		args: (server.args || []).map(fill),
		env: Object.fromEntries(env),
	};
}
