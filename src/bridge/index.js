import fsOperation from "fileSystem";
import { privateFolder } from "lib/privateFile";
import secrets, { SECRETS } from "lib/secrets";
import Url from "utils/Url";
import command from "./command";
import guard, { newKey } from "./guard";
import mcp from "./mcp";
import termuxScript from "./termux";
import { forgetOutside } from "./userTools";

const FIRST_PORT = 8436;
const TRIES = 10;
/** Where the `kite` command in Alpine finds Kite. */
const CONNECTION = ["alpine", "etc", "kite-connection"];
const LAUNCHER = () => `${Bridge.file.applicationDirectory}kite.sh`;

let server = null;
let starting = null;
let insideKey = "";

/**
 * The connection between terminals and the editor. `kite` commands and the
 * tools of coding agents arrive here over 127.0.0.1.
 */
export default {
	start,
	stop,
	connectOutside,
	disconnectOutside,
	get outsideAllowed() {
		return Boolean(secrets.get(SECRETS.outsideKey));
	},
	get port() {
		return server?.port || null;
	},
};

/** Starts listening; more calls do nothing. */
async function start() {
	if (server) {
		// Alpine may have been installed since.
		await writeConnection();
		return server.port;
	}
	if (typeof globalThis.CreateServer !== "function") return null;
	starting ??= listen().finally(() => {
		starting = null;
	});
	return starting;
}

async function listen() {
	insideKey = newKey();
	for (let port = FIRST_PORT; port < FIRST_PORT + TRIES; port++) {
		const opened = await open(port).catch(() => null);
		if (!opened) continue;
		server = opened;
		await writeConnection();
		return port;
	}
	console.warn("Kite could not open a port for terminals.");
	return null;
}

function open(port) {
	return new Promise((resolve, reject) => {
		const http = CreateServer(
			port,
			() => {
				http.setOnRequestHandler((request) => respond(http, request));
				resolve({ port, http });
			},
			reject,
		);
	});
}

function stop() {
	server?.http.stop();
	server = null;
}

/** Only Kite's own user can read this file. */
async function writeConnection() {
	const url = Url.join(privateFolder(), ...CONNECTION);
	const folder = Url.dirname(url);
	if (!(await fsOperation(folder).exists())) return;
	const text = `http://127.0.0.1:${server.port}\n${insideKey}\n`;
	const file = fsOperation(url);
	if (await file.exists()) await file.writeFile(text);
	else await fsOperation(folder).createFile(Url.basename(url), text);
}

async function respond(http, request) {
	const answer = await handle(request).catch((error) => ({
		status: 500,
		body: `kite: ${error?.message || error}`,
	}));
	const nothing = () => {};
	http.send(
		request.requestId,
		{ headers: { "Content-Type": "text/plain; charset=utf-8" }, ...answer },
		nothing,
		nothing,
	);
}

/**
 * @param {{path: string, method: string, headers: Record<string, string>, body?: string}} request
 * @returns {Promise<{status: number, body: string, headers?: object}>}
 */
export async function handle({ path, method, headers, body }) {
	const { caller, status, message } = guard(
		{ headers },
		{ inside: insideKey, outside: secrets.get(SECRETS.outsideKey) || "" },
	);
	if (!caller) return { status, body: message };
	if (path === "/setup" && method === "GET") {
		const launcher = await fsOperation(LAUNCHER()).readFile("utf-8");
		const key = headers.authorization.split(/\s+/)[1];
		return { status: 200, body: termuxScript(server.port, key, launcher) };
	}
	if (method !== "POST") return { status: 405, body: "Use POST" };
	if (path === "/command") return command(body, caller);
	if (path !== "/mcp") return { status: 404, body: "Not found" };
	const answer = await mcp(JSON.parse(body), caller);
	return answer
		? {
				status: 200,
				body: JSON.stringify(answer),
				headers: { "Content-Type": "application/json; charset=utf-8" },
			}
		: { status: 202, body: "" };
}

/**
 * Lets Termux or another app on this phone in, with a key of its own.
 * @returns {Promise<string>} the command to run there once
 */
async function connectOutside() {
	const port = await start();
	if (!port) throw new Error("Kite could not open a port on this phone.");
	const key = secrets.get(SECRETS.outsideKey) || newKey();
	await secrets.set(SECRETS.outsideKey, key);
	return `curl -fsS -H "Authorization: Bearer ${key}" http://127.0.0.1:${port}/setup | bash`;
}

/** The key stops working at once. */
async function disconnectOutside() {
	await secrets.set(SECRETS.outsideKey, null);
	await forgetOutside();
}
