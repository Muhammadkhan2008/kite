import * as alpine from "lib/alpine";

const LOG_LINES = 300;
const READY_TIMEOUT = 90000;
const STOP_WAIT = 3000;

/** Static files are served with a UTF-8 charset so non-English text shows. */
const STATIC_SERVER =
	"python3 -c \"import http.server as s;H=s.SimpleHTTPRequestHandler;H.extensions_map.update({e:t+'; charset=utf-8' for e,t in {'.html':'text/html','.htm':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.txt':'text/plain','.md':'text/plain','.svg':'image/svg+xml'}.items()});s.test(HandlerClass=H,port=int(__import__('os').environ['PORT']),bind='127.0.0.1')\"";

/** @type {Map<string, Server>} */
const servers = new Map();
const listeners = new Set();
let counter = 0;

/**
 * @typedef {object} Server
 * @property {string} id Kite's own id for this server
 * @property {string} project project name
 * @property {string} cwd folder inside Alpine
 * @property {string} command what the user (or agent) asked to run
 * @property {"static"|"server"} kind
 * @property {number} port
 * @property {string} url always loopback
 * @property {string|null} processId the background process Kite owns
 * @property {number} startedAt
 * @property {"starting"|"ready"|"exited"|"stopped"|"stop-unconfirmed"} status
 * @property {number|null} exitCode
 * @property {string[]} log last lines of output
 */

/**
 * Servers Kite started. Each one is stopped through its own process handle,
 * never by name, so other servers and other apps are left alone.
 */
export default {
	list,
	get,
	start,
	stop,
	restart,
	remove,
	isPortBusy,
	freePort,
	onChange,
	STATIC_SERVER,
};

function list() {
	return [...servers.values()].sort((a, b) => b.startedAt - a.startedAt);
}

function get(id) {
	return servers.get(id) || null;
}

/**
 * Starts a server, or returns the running one for the same folder and command.
 * Throws `{code: "port-busy"}` when something Kite did not start holds the
 * port, and `{code: "port-owned", server}` when another Kite server does.
 * @param {{project: string, cwd: string, command?: string, kind?: "static"|"server", port: number}} options
 * @returns {Promise<{server: Server, reused: boolean}>}
 */
async function start({ project, cwd, command, kind = "server", port }) {
	if (!cwd) {
		throw new Error(
			`"${project}" is not reachable from the terminal, so nothing was started.`,
		);
	}
	const wanted = kind === "static" ? STATIC_SERVER : String(command || "");
	if (!wanted.trim()) throw new Error("Nothing to run");
	const same = list().find(
		(server) =>
			server.cwd === cwd && server.command === wanted && isLive(server),
	);
	if (same && (same.status === "starting" || (await respond(same.port)))) {
		return { server: same, reused: true };
	}
	const owner = list().find(
		(server) => server.port === port && isLive(server) && server !== same,
	);
	if (owner) {
		throw Object.assign(
			new Error(`Port ${port} is used by ${owner.project}: ${label(owner)}`),
			{ code: "port-owned", server: owner },
		);
	}
	if (same) await stop(same.id);
	if (await respond(port)) {
		throw Object.assign(
			new Error(
				`Port ${port} is already in use by a program Kite did not start. Pick another port.`,
			),
			{ code: "port-busy", port },
		);
	}
	const server = same || {
		id: `srv-${Date.now().toString(36)}-${++counter}`,
		project,
		cwd,
		command: wanted,
		kind,
		port,
		url: `http://127.0.0.1:${port}`,
		log: [],
	};
	Object.assign(server, {
		processId: null,
		startedAt: Date.now(),
		status: "starting",
		exitCode: null,
	});
	addLog(
		server,
		`$ ${kind === "static" ? `static server on :${port}` : wanted}`,
	);
	const proc = await alpine.start(script(server), (text) => {
		for (const line of text.split("\n")) if (line.trim()) addLog(server, line);
	});
	server.processId = proc.id;
	server.done = proc.done;
	servers.set(server.id, server);
	proc.done.then((code) => {
		if (server.processId !== proc.id) return;
		server.exitCode = code;
		if (server.status !== "stopped") server.status = "exited";
		addLog(server, `Exited with code ${code}`);
		emit();
	});
	emit();
	waitUntilReady(server, proc.id);
	return { server, reused: false };
}

/**
 * Stops one server through its own process handle and waits for its exit.
 * @returns {Promise<boolean>} false when the exit could not be confirmed
 */
async function stop(id) {
	const server = servers.get(id);
	if (!server || !isLive(server)) return true;
	const sent = await alpine.stop(server.processId);
	const exited = await Promise.race([
		server.done.then(() => true),
		new Promise((resolve) => setTimeout(resolve, STOP_WAIT, false)),
	]);
	server.status = sent && exited ? "stopped" : "stop-unconfirmed";
	addLog(
		server,
		server.status === "stopped"
			? "Stopped by Kite"
			: "Kite asked the server to stop but could not confirm it ended",
	);
	emit();
	return server.status === "stopped";
}

async function restart(id) {
	const server = servers.get(id);
	if (!server) throw new Error("This server is no longer listed");
	if (!(await stop(id))) {
		throw new Error(
			"The old server did not confirm it stopped, so it was not started again.",
		);
	}
	servers.delete(id);
	const { project, cwd, command, kind, port } = server;
	return start({ project, cwd, command, kind, port });
}

/** Forgets a server that is no longer running. */
function remove(id) {
	const server = servers.get(id);
	if (server && isLive(server)) return false;
	servers.delete(id);
	emit();
	return true;
}

/** True when something answers on the port, Kite-owned or not. */
async function isPortBusy(port) {
	return (
		list().some((server) => server.port === port && isLive(server)) ||
		respond(port)
	);
}

/** The first port from `from` that nobody uses. */
async function freePort(from) {
	for (let port = from; port < from + 50; port++) {
		if (!(await isPortBusy(port))) return port;
	}
	throw new Error(`No free port between ${from} and ${from + 49}`);
}

function onChange(listener) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

function isLive(server) {
	return server.status === "starting" || server.status === "ready";
}

function label(server) {
	return server.kind === "static" ? "static files" : server.command;
}

function script(server) {
	const folder = alpine.quote(server.cwd);
	return [
		`cd ${folder} || { echo "Kite: could not open ${server.cwd.replace(/["$`\\]/g, "")}. Nothing was started." >&2; exit 97; }`,
		`export PORT=${server.port} HOST=127.0.0.1`,
		server.kind === "static"
			? 'command -v python3 >/dev/null || { echo "Kite: the static server needs Python. Run: apk add python3" >&2; exit 127; }'
			: "",
		`exec sh -c ${alpine.quote(server.command)}`,
	]
		.filter(Boolean)
		.join("\n");
}

/** Polls the URL until it answers, the process ends or time runs out. */
async function waitUntilReady(server, processId) {
	const until = Date.now() + READY_TIMEOUT;
	while (server.processId === processId && server.status === "starting") {
		if (await respond(server.port)) {
			server.status = "ready";
			addLog(server, `Ready at ${server.url}`);
			emit();
			return;
		}
		if (Date.now() > until) {
			addLog(
				server,
				`No answer on port ${server.port} yet. Is it the port the app uses?`,
			);
			emit();
			return;
		}
		await new Promise((resolve) => setTimeout(resolve, 1000));
	}
}

/** Whether anything accepts HTTP connections on the loopback port. */
async function respond(port) {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 1500);
	try {
		await fetch(`http://127.0.0.1:${port}/`, {
			mode: "no-cors",
			cache: "no-store",
			signal: controller.signal,
		});
		return true;
	} catch {
		return false;
	} finally {
		clearTimeout(timer);
	}
}

function addLog(server, line) {
	server.log.push(alpine.stripAnsi(line).slice(0, 500));
	if (server.log.length > LOG_LINES)
		server.log.splice(0, server.log.length - LOG_LINES);
	emit();
}

function emit() {
	for (const listener of listeners) listener();
}
