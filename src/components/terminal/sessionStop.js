import { loadKey, withKey } from "lib/terminalKey";

/** How long to wait for the terminal server to confirm a stop. */
export const STOP_TIMEOUT = 8000;

/**
 * Asks the terminal server to end a shell and waits for its answer. A shell
 * the server no longer knows (404) counts as stopped, unless Android still
 * lists its process: a restarted server forgets shells that keep running.
 * @param {{port: number|string, pid: string|number}} session
 * @returns {Promise<{stopped: true} | {stopped: false, error: string}>}
 */
export async function requestStop({ port, pid }) {
	let forgotten = false;
	try {
		await loadKey();
		await withTimeout(
			new Promise((resolve, reject) => {
				Bridge.http.sendRequest(
					withKey(`http://127.0.0.1:${port}/terminals/${pid}/terminate`),
					{ method: "POST", data: {} },
					(res) => {
						if (!res?.status || (res.status >= 200 && res.status < 300)) {
							resolve();
						} else reject(statusError(res));
					},
					(err) => {
						forgotten = err?.status === 404;
						if (forgotten) resolve();
						else reject(statusError(err));
					},
				);
			}),
			STOP_TIMEOUT,
		);
		if (forgotten && (await shellAlive(pid))) {
			throw new Error("The terminal server lost this shell, but it still runs");
		}
		return { stopped: true };
	} catch (error) {
		console.error(`Failed to stop terminal ${pid}:`, error);
		return { stopped: false, error: error?.message || String(error) };
	}
}

/**
 * Whether a shell process still runs, from Android's process list.
 * @param {string|number} pid
 * @returns {Promise<boolean|null>} null when it cannot be checked
 */
export async function shellAlive(pid) {
	if (typeof Executor === "undefined" || !Executor.listAllProcesses)
		return null;
	try {
		const list = await Executor.listAllProcesses();
		return list.some((item) => String(item.pid) === String(pid));
	} catch {
		return null;
	}
}

/** The error a start gives when its tab closed first. */
export function cancelledStart() {
	const error = new Error("The terminal tab closed before its shell started");
	error.cancelled = true;
	error.reported = true;
	return error;
}

function withTimeout(promise, ms) {
	let timer;
	const timeout = new Promise((_, reject) => {
		timer = setTimeout(
			() => reject(new Error("The terminal server did not reply")),
			ms,
		);
	});
	return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function statusError(res) {
	const status = res?.status ? ` (HTTP ${res.status})` : "";
	return new Error(`${res?.error || "The stop request failed"}${status}`);
}
