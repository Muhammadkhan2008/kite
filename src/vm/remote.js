import { quote } from "lib/alpine";
import outputReader from "./outputReader";

/** Kite's script says something this often, so a dead connection is noticed. */
const BEAT_SECONDS = 8;
const STOP_WAIT = 6000;
export const NO_FOLDER = 97;

/**
 * Runs a command on a VM, in its folder.
 * @param {import("./vms").Vm} vm
 * @param {string} command
 * @param {{timeout?: number, folder?: string, onOutput?: (text: string) => void}} [options] seconds; "" is the user's home
 * @returns {Promise<{done: Promise<number>, stop: () => Promise<boolean>}>}
 *   done: the exit code, or a rejection when the connection was lost;
 *   stop: true when it has really ended
 */
export async function start(
	vm,
	command,
	{ timeout = 120, folder = vm.folder, onOutput } = {},
) {
	const word = `KITE${crypto.randomUUID()}`;
	let runId = null;
	let session = null;
	let code = null;
	let settle;
	const done = new Promise((resolve, reject) => {
		settle = { resolve, reject };
	});
	// Nobody may be waiting yet when it fails.
	done.catch(() => {});
	const read = outputReader(word, (note) => {
		if (note.startsWith(":")) session = Number(note.slice(1));
		if (!note.startsWith("=")) return;
		code = Number(note.slice(1));
		settle.resolve(code);
		// A program left in the background would keep the channel open.
		if (runId) close(runId);
	});
	await new Promise((resolve, reject) => {
		sftp.runUsingProfile(
			vm.id,
			script(word, command, timeout, folder),
			({ type, sessionId, data, message }) => {
				if (type === "ready") {
					runId = sessionId;
					if (code !== null) close(runId);
					resolve();
				} else if (type === "data") {
					const text = read(data);
					if (text) onOutput?.(text);
				} else {
					resolve();
					settle.reject(lost(vm, message));
				}
			},
			(error) => reject(refused(vm, error)),
		);
	});
	return {
		done,
		async stop() {
			if (code !== null) return true;
			if (session) await capture(vm, stopping(session)).catch(() => {});
			const hasEnded = await Promise.race([
				done.then(
					() => true,
					() => true,
				),
				new Promise((resolve) => setTimeout(resolve, STOP_WAIT, false)),
			]);
			close(runId);
			return hasEnded;
		},
	};
}

/**
 * Runs a short command to its end.
 * @param {import("./vms").Vm} vm
 * @param {string} command
 * @param {{timeout?: number, folder?: string, signal?: AbortSignal, onOutput?: (text: string) => void}} [options]
 * @returns {Promise<{code: number, output: string}>}
 */
export async function capture(vm, command, options = {}) {
	let output = "";
	const run = await start(vm, command, {
		folder: "",
		...options,
		onOutput(text) {
			output += text;
			options.onOutput?.(text);
		},
	});
	const stop = () => run.stop();
	options.signal?.addEventListener("abort", stop, { once: true });
	if (options.signal?.aborted) stop();
	try {
		const code = await run.done;
		return { code, output };
	} finally {
		options.signal?.removeEventListener("abort", stop);
	}
}

/** The login shell knows the programs the user installed for themselves. */
function script(word, command, timeout, folder) {
	const lines = [
		"read -r pid name state parent group session rest < /proc/$$/stat",
		`printf '\\0${word}:%s\\0' "$session"`,
		`(while sleep ${BEAT_SECONDS}; do printf '\\0'; done) & beat=$!`,
		"trap 'kill $beat 2>/dev/null' EXIT",
		"export TERM=dumb NO_COLOR=1 PAGER=cat GIT_PAGER=cat DEBIAN_FRONTEND=noninteractive",
		folder
			? `cd ${quote(folder)} 2>/dev/null || { printf '\\0${word}=${NO_FOLDER}\\0'; exit ${NO_FOLDER}; }`
			: "cd",
		"shell=$(command -v bash || command -v sh)",
		`timeout -k 5 ${timeout} "$shell" -lc ${quote(command)} </dev/null 2>&1`,
		`printf '\\0${word}=%s\\0' "$?"`,
	];
	return `sh -c ${quote(lines.join("\n"))}`;
}

/** Ends what the command started, except what was made to outlive it. */
function stopping(session) {
	return `pkill -TERM -s ${session}; for i in 1 2 3; do pgrep -s ${session} >/dev/null || exit 0; sleep 1; done; pkill -KILL -s ${session}`;
}

function close(runId) {
	if (!runId) return;
	sftp.stopRun(
		runId,
		() => {},
		() => {},
	);
}

function lost(vm, message) {
	const why = message ? ` (${message})` : "";
	return new Error(
		`The connection to "${vm.name}" was lost before the command ended${why}. It may still be running there: check before you run it again.`,
	);
}

function refused(vm, error) {
	return new Error(`Nothing was run: ${noConnection(vm, error)}`);
}

/** Why there is no connection, as the native side tells it. */
export function noConnection(vm, error) {
	const why =
		error?.code === "HOST_KEY_REJECTED" || error?.code === "HOST_KEY_CHANGED"
			? "its identity was not trusted"
			: error?.message || String(error);
	return `Kite could not connect to "${vm.name}" (${vm.address}): ${why}`;
}
