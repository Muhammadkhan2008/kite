import { capture, noConnection } from "./remote";

/** What listens on a server but is no website. */
const OTHERS = new Set([
	22, 25, 53, 111, 465, 587, 631, 993, 995, 2049, 3306, 5355, 5432, 5672, 6379,
	9042, 11211, 27017, 33060,
]);
/** Names of programs are only told to the administrator. */
const LIST =
	"{ sudo -n ss -ltnp || ss -ltnp || netstat -ltnp || netstat -ltn; } 2>/dev/null";
/** Ports that stay on the phone because the user has the page open. */
const kept = new Set();

/**
 * Shows a port of a VM on this phone, through its SSH connection: no firewall
 * has to let it in, and nobody else in the network can open it.
 * @param {import("./vms").Vm} vm
 * @param {number} port
 * @returns {Promise<number>} the port on this phone
 */
export async function keepOpen(vm, port) {
	kept.add(keyOf(vm, port));
	return open(vm, port);
}

/**
 * Shows a port of a VM on this phone while something is done with it.
 * @template T
 * @param {import("./vms").Vm} vm
 * @param {number} port
 * @param {(local: number) => Promise<T>} work the port on this phone
 * @returns {Promise<T>}
 */
export async function withPort(vm, port, work) {
	const local = await open(vm, port);
	try {
		return await work(local);
	} finally {
		if (!kept.has(keyOf(vm, port))) close(vm, port);
	}
}

/**
 * The websites and APIs that wait for visitors on a VM.
 * @param {import("./vms").Vm} vm
 * @param {{signal?: AbortSignal}} [options]
 * @returns {Promise<Array<{port: number, program: string}>>}
 */
export async function listening(vm, { signal } = {}) {
	const { output } = await capture(vm, LIST, { timeout: 20, signal });
	const found = new Map();
	for (const line of output.split("\n")) {
		if (!/\bLISTEN\b/.test(line)) continue;
		const port = Number(line.match(/\S:(\d+)\s/)?.[1]);
		if (!port || OTHERS.has(port)) continue;
		const program =
			line.match(/\(\("([^"]+)"/)?.[1] || line.match(/\d+\/(\S+)/)?.[1] || "";
		if (!found.get(port)) found.set(port, program);
	}
	return [...found]
		.map(([port, program]) => ({ port, program }))
		.sort((a, b) => a.port - b.port);
}

function open(vm, port) {
	return new Promise((resolve, reject) => {
		sftp.openTunnel(
			vm.id,
			port,
			(local) => resolve(Number(local)),
			(error) => reject(new Error(noConnection(vm, error))),
		);
	});
}

function close(vm, port) {
	sftp.closeTunnel(vm.id, port, () => {}, console.warn);
}

function keyOf(vm, port) {
	return `${vm.id}:${port}`;
}
