import servers from "runPanel/servers";
import inOwnNetwork from "utils/ownNetwork";
import { listening, withPort } from "vm/ports";
import { isLoopback, portOf, throughTunnel } from "vm/site";

/** Where the usual dev servers listen, with the next one when it is taken. */
const PORTS = [
	3000, 3001, 4173, 4200, 4321, 5000, 5173, 5174, 5175, 8000, 8080, 8081,
];

/**
 * Opens a page where it really is. In a VM chat 127.0.0.1 is the VM, whose
 * port comes to this phone through SSH. A server on this phone that does not
 * answer at the phone's address in the Wi-Fi is asked on 127.0.0.1. When
 * nothing is there, the error says which servers do answer.
 * @template T
 * @param {string} url
 * @param {import("vm/vms").Vm|undefined} vm
 * @param {(address: string) => Promise<T>} open
 * @returns {Promise<{url: string, answer: T, tunnel?: string}>} tunnel: the
 *   host and port here that stand for the VM's
 */
export default async function visit(url, vm, open) {
	if (vm && isLoopback(url)) return onVm(url, vm, open);
	try {
		return { url, answer: await open(url) };
	} catch (error) {
		if (error.name === "AbortError") throw error;
		const here = vm ? null : await onThisPhone(url);
		if (here) return { url: here, answer: await open(here) };
		error.message += vm ? closedPort(url, vm) : await runningServers(url);
		throw error;
	}
}

function onVm(url, vm, open) {
	return withPort(vm, portOf(url), async (local) => {
		const here = throughTunnel(url, local);
		const tunnel = new URL(here).host;
		try {
			return { url, tunnel, answer: await open(here) };
		} catch (error) {
			if (error.name === "AbortError") throw error;
			const known = await listening(vm).catch(() => []);
			const found = known.map(({ port, program }) =>
				program ? `${port} (${program})` : port,
			);
			error.message =
				error.message.replaceAll(tunnel, new URL(url).host) +
				(found.length
					? ` Ports that answer on the VM: ${found.join(", ")}.`
					: " No web server runs on the VM: start one with background_start.");
			throw error;
		}
	});
}

function closedPort(url, vm) {
	const { hostname } = new URL(url);
	if (!vm.address.includes(hostname)) return "";
	return ` From outside this port is closed: the server may listen on 127.0.0.1 only, or the provider's firewall does not let it in (only the user can change that). http://127.0.0.1:${portOf(url)} works for you without it.`;
}

/**
 * The same page on 127.0.0.1. Dev servers also print the phone's address in
 * the Wi-Fi, where often nothing answers.
 * @param {string} url
 * @returns {Promise<string|null>} null when nothing answers on that port here
 */
async function onThisPhone(url) {
	const page = new URL(url);
	const { hostname, port } = page;
	if (isLoopback(url) || !port || !inOwnNetwork(hostname)) return null;
	if (!(await servers.isPortBusy(Number(port)))) return null;
	page.hostname = "127.0.0.1";
	return page.href;
}

/** Which servers do answer, for a page that did not. */
async function runningServers(url) {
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
