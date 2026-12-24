import * as alpine from "lib/alpine";
import startStaticServer from "./staticServer";

const LOG_LINES = 300;
const READY_TIMEOUT = 90000;
const STOP_WAIT = 3000;
const SAID_PORT =
	/https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\]):(\d+)/;

/** @type {Map<string, Server>} */
const servers = new Map();
/** Starts in flight, by task key, so a double tap launches once. */
const pending = new Map();
/** Ports claimed by a start that has not finished yet. */
const reserved = new Set();
const listeners = new Set();
let counter = 0;

/**
 * @typedef {object} Server
 * @property {string} id Kite's own id for this server
 * @property {string} project project name
 * @property {string} projectUrl the project's folder URL: its stable id
 * @property {string|null} cwd folder inside Alpine (null for static files)
 * @property {string} command what the user (or agent) asked to run
 * @property {"static"|"server"} kind
 * @property {number} port where it answers
 * @property {number} askedPort where it should; some servers pick another one
 * @property {string} url always loopback
 * @property {{id: string, done: Promise<number>, stop: () => Promise<boolean>}|null} handle
 * @property {number} startedAt
 * @property {"starting"|"ready"|"exited"|"stopped"|"stop-unconfirmed"} status
 * @property {number|null} exitCode
 * @property {string[]} log last lines of output
 */

/**
 * Servers Kite started. Each one is stopped through its own handle, never by
 * name. A server whose stop was not confirmed keeps its handle and blocks a
 * new start of the same task until its exit is confirmed.
 */
export default {
	list,
	forProject,
	get,
	start,
	stop,
	restart,
	check,
	remove,
	isPortBusy,
	freePort,
	onChange,
};

function list() {
	return [...servers.values()].sort((a, b) => b.startedAt - a.startedAt);
}

/** Servers that belong to one project (matched by folder URL). */
function forProject(projectUrl) {
	return list().filter((server) => server.projectUrl === projectUrl);
}

function get(id) {
	return servers.get(id) || null;
}

/**
 * Starts a server, or returns the running one for the same task. Two calls
 * at the same time share one launch.
 * Throws `{code: "port-busy"}` when something Kite did not start holds the
 * port, `{code: "port-owned", server}` when another Kite server does, and
 * `{code: "stop-unconfirmed", server}` while an earlier copy may still run.
 * @param {{project: string, projectUrl: string, cwd?: string|null, command?: string, kind?: "static"|"server", port: number}} options
 * @returns {Promise<{server: Server, reused: boolean}>}
 */
function start(options) {
	const kind = options.kind === "static" ? "static" : "server";
	const command = kind === "static" ? "" : String(options.command || "").trim();
	const key = `${options.projectUrl}\n${kind}\n${command}`;
	const flight = `${key}\n${options.port}`;
	if (pending.has(flight)) {
		return pending.get(flight).then(({ server }) => ({ server, reused: true }));
	}
	const job = launch({ ...options, kind, command }, key).finally(() => {
		pending.delete(flight);
	});
	pending.set(flight, job);
	return job;
}

async function launch({ project, projectUrl, cwd, command, kind, port }, key) {
	if (kind === "server" && !cwd) {
		throw new Error(
			`"${project}" is not reachable from the terminal, so nothing was started.`,
		);
	}
	if (kind === "server" && !command) throw new Error("Nothing to run");
	const same = list().find((server) => taskKey(server) === key);
	if (same?.status === "stop-unconfirmed") {
		throw Object.assign(
			new Error(
				"The previous copy did not confirm it stopped. Use Retry stop or Check status first.",
			),
			{ code: "stop-unconfirmed", server: same },
		);
	}
	if (
		same &&
		[same.port, same.askedPort].includes(port) &&
		isLive(same) &&
		(same.status === "starting" || (await respond(same.port)))
	) {
		return { server: same, reused: true };
	}
	const owner = list().find(
		(server) => server.port === port && holdsHandle(server) && server !== same,
	);
	if (owner || reserved.has(port)) {
		throw Object.assign(
			new Error(
				owner
					? `Port ${port} is used by ${owner.project}: ${label(owner)}`
					: `Port ${port} is being started by another task`,
			),
			{ code: "port-owned", server: owner },
		);
	}
	reserved.add(port);
	try {
		return await claimed(
			{ project, projectUrl, cwd, command, kind, port },
			same,
		);
	} finally {
		reserved.delete(port);
	}
}

/** The rest of a launch, while the port is reserved for it. */
async function claimed(
	{ project, projectUrl, cwd, command, kind, port },
	same,
) {
	if (same && isLive(same) && !(await stop(same.id))) {
		throw Object.assign(new Error("The previous copy did not stop."), {
			code: "stop-unconfirmed",
			server: same,
		});
	}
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
		log: [],
	};
	// A task started again takes everything from this request, above all
	// the port the user picked now.
	Object.assign(server, {
		project,
		projectUrl,
		cwd: cwd || null,
		command,
		kind,
		port,
		askedPort: port,
		url: address(port),
		handle: null,
		startedAt: Date.now(),
		status: "starting",
		exitCode: null,
	});
	addLog(
		server,
		`$ ${kind === "static" ? `static files on :${port}` : command}`,
	);
	const handle = await startHandle(server).catch((error) => {
		addLog(server, error.message);
		server.status = "stopped";
		emit();
		throw error;
	});
	server.handle = handle;
	servers.set(server.id, server);
	handle.done.then((code) => {
		if (server.handle !== handle) return;
		server.exitCode = code;
		server.status =
			server.status === "stopped" || server.status === "stop-unconfirmed"
				? "stopped"
				: "exited";
		addLog(server, `Exited with code ${code}`);
	});
	emit();
	if (kind === "static") {
		server.status = "ready";
		addLog(server, `Ready at ${server.url}`);
	} else waitUntilReady(server, handle);
	return { server, reused: false };
}

function startHandle(server) {
	return server.kind === "static"
		? startStaticServer(server.projectUrl, server.port, (line) =>
				addLog(server, line),
			)
		: startProcess(server);
}

async function startProcess(server) {
	const proc = await alpine.start(script(server), (text) => {
		for (const line of text.split("\n")) if (line.trim()) addLog(server, line);
	});
	return { id: proc.id, done: proc.done, stop: () => alpine.stop(proc.id) };
}

/**
 * Stops one server through its own handle and waits for its exit. Also used
 * to retry a stop that was not confirmed.
 * @returns {Promise<boolean>} false when the exit could not be confirmed
 */
async function stop(id) {
	const server = servers.get(id);
	if (!server || !holdsHandle(server)) return true;
	const sent = await server.handle.stop();
	const exited = await settled(server.handle.done, STOP_WAIT);
	server.status = sent && exited ? "stopped" : "stop-unconfirmed";
	addLog(
		server,
		server.status === "stopped"
			? "Stopped by Kite"
			: "Kite asked the server to stop but could not confirm it ended",
	);
	return server.status === "stopped";
}

/**
 * Looks again at a server whose stop was not confirmed.
 * @returns {Promise<Server["status"]>}
 */
async function check(id) {
	const server = servers.get(id);
	if (!server) return "stopped";
	if (
		server.status === "stop-unconfirmed" &&
		(await settled(server.handle.done, 300))
	) {
		server.status = "stopped";
		addLog(server, "Exit confirmed");
	} else if (server.status === "stop-unconfirmed") {
		addLog(
			server,
			(await respond(server.port))
				? `Still answering on port ${server.port}`
				: `No answer on port ${server.port}, but the process has not reported its exit`,
		);
	}
	return server.status;
}

async function restart(id) {
	const server = servers.get(id);
	if (!server) throw new Error("This server is no longer listed");
	if (!(await stop(id))) {
		throw new Error(
			"The old server did not confirm it stopped, so it was not started again.",
		);
	}
	const { project, projectUrl, cwd, command, kind, port } = server;
	return start({ project, projectUrl, cwd, command, kind, port });
}

/** Forgets a server whose process has ended. */
function remove(id) {
	const server = servers.get(id);
	if (server && holdsHandle(server)) return false;
	servers.delete(id);
	emit();
	return true;
}

/** True when something answers on the port, Kite-owned or not. */
async function isPortBusy(port) {
	return (
		reserved.has(port) ||
		list().some((server) => server.port === port && holdsHandle(server)) ||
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

/** Running, or possibly still running. */
function holdsHandle(server) {
	return isLive(server) || server.status === "stop-unconfirmed";
}

function taskKey(server) {
	return `${server.projectUrl}\n${server.kind}\n${server.command}`;
}

function label(server) {
	return server.kind === "static" ? "static files" : server.command;
}

function settled(promise, ms) {
	return Promise.race([
		promise.then(() => true),
		new Promise((resolve) => setTimeout(resolve, ms, false)),
	]);
}

function script(server) {
	const folder = alpine.quote(server.cwd);
	return [
		`cd ${folder} || { echo "Kite: could not open ${server.cwd.replace(/["$`\\]/g, "")}. Nothing was started." >&2; exit 97; }`,
		`export PORT=${server.port} HOST=127.0.0.1`,
		`exec sh -c ${alpine.quote(server.command)}`,
	].join("\n");
}

/** Polls the URL until it answers, the process ends or time runs out. */
async function waitUntilReady(server, handle) {
	const until = Date.now() + READY_TIMEOUT;
	while (server.handle === handle && server.status === "starting") {
		const port = await answeringPort(server);
		if (port) {
			if (server.status !== "starting") return;
			if (port !== server.port) {
				addLog(server, `It listens on ${port}, not on ${server.port}`);
				Object.assign(server, { port, url: address(port) });
			}
			server.status = "ready";
			addLog(server, `Ready at ${server.url}`);
			return;
		}
		if (Date.now() > until) {
			addLog(
				server,
				`No answer on port ${server.port} yet. Is it the port the app uses?`,
			);
			return;
		}
		await new Promise((resolve) => setTimeout(resolve, 1000));
	}
}

/**
 * The asked port, or the one the server says it took instead: Vite and Next
 * go on to the next free port, others never read PORT.
 */
async function answeringPort(server) {
	if (await respond(server.port)) return server.port;
	const begin = server.log.findLastIndex((line) => line.startsWith("$ "));
	const said = SAID_PORT.exec(server.log.slice(begin + 1).join("\n"));
	const port = Number(said?.[1]);
	if (!port || ownedByOther(server, port)) return 0;
	return (await respond(port)) ? port : 0;
}

function ownedByOther(server, port) {
	return (
		reserved.has(port) ||
		list().some((it) => it !== server && it.port === port && holdsHandle(it))
	);
}

function address(port) {
	return `http://127.0.0.1:${port}`;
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
		// A free port refuses at once. One that lets us wait is taken.
		return controller.signal.aborted;
	} finally {
		clearTimeout(timer);
	}
}

function addLog(server, line) {
	server.log.push(alpine.stripAnsi(line).slice(0, 500));
	if (server.log.length > LOG_LINES) {
		server.log.splice(0, server.log.length - LOG_LINES);
	}
	emit();
}

function emit() {
	for (const listener of listeners) listener();
}
