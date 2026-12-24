import servers from "runPanel/servers";
import inOwnNetwork from "utils/ownNetwork";

const LOOPBACK = /^(localhost|127(\.\d+){3}|0\.0\.0\.0|\[::1\])$/i;
/** Where the usual dev servers listen, with the next one when it is taken. */
const PORTS = [
	3000, 3001, 4173, 4200, 4321, 5000, 5173, 5174, 5175, 8000, 8080, 8081,
];

/**
 * The same page on 127.0.0.1. Dev servers also print the phone's address in
 * the Wi-Fi, where often nothing answers.
 * @param {string} url
 * @returns {Promise<string|null>} null when nothing answers on that port here
 */
export async function onThisPhone(url) {
	const page = new URL(url);
	const { hostname, port } = page;
	if (LOOPBACK.test(hostname) || !port || !inOwnNetwork(hostname)) return null;
	if (!(await servers.isPortBusy(Number(port)))) return null;
	page.hostname = "127.0.0.1";
	return page.href;
}

/** Which servers do answer, for a page that did not. */
export async function runningServers(url) {
	if (!inOwnNetwork(new URL(url).hostname)) return "";
	const own = servers.list().filter(({ status }) => status === "ready");
	const known = new Map(
		own.map((server) => [
			server.port,
			server.kind === "static" ? "static files" : server.command,
		]),
	);
	const others = await Promise.all(
		PORTS.filter((port) => !known.has(port)).map(async (port) =>
			(await servers.isPortBusy(port)) ? port : 0,
		),
	);
	const found = [
		...[...known].map(([port, name]) => `http://127.0.0.1:${port} (${name})`),
		...others.filter(Boolean).map((port) => `http://127.0.0.1:${port}`),
	];
	return found.length
		? ` Servers that answer now: ${found.join(", ")}.`
		: " No server answers on the usual ports: start one with start_server.";
}
