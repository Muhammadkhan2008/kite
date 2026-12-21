import { handleOpenRequests } from "lib/kiteOpen";

/**
 * Runs shell scripts inside Alpine (proot) in the background and streams
 * their output. Shared by agent CLIs, offline AI and other installers.
 * KITE_BACKGROUND tells the `kite` launcher there is no terminal: it then
 * sends its open request on stdout, and Kite opens the path from here.
 */

export function quote(value) {
	return `'${String(value).replaceAll("'", `'"'"'`)}'`;
}

/**
 * Starts a script and returns its process id and a promise of the exit code.
 * @param {string} script
 * @param {(text: string) => void} onOutput
 * @returns {Promise<{id: string, done: Promise<number>}>}
 */
export async function start(script, onOutput) {
	let finish;
	const done = new Promise((resolve) => {
		finish = resolve;
	});
	const id = await Executor.BackgroundExecutor.start(
		`sh -c ${quote(`export KITE_BACKGROUND=1\n${script}\n`)}`,
		(type, data) => {
			if (type === "exit") finish(Number(data));
			else onOutput(stripAnsi(handleOpenRequests(data)));
		},
		true,
	);
	return { id, done };
}

/**
 * Runs a script to the end, line by line.
 * @returns {Promise<number>} exit code
 */
export async function stream(script, onLog) {
	const { done } = await start(script, (text) => {
		for (const line of text.split("\n")) if (line.trim()) onLog(line.trim());
	});
	return done;
}

/** Runs a script and returns everything it printed. */
export async function capture(script) {
	let output = "";
	const { done } = await start(script, (text) => {
		output += text;
	});
	const code = await done;
	return { code, output };
}

export function stop(id) {
	return Executor.BackgroundExecutor.stop(id).catch(() => {});
}

/** Makes sure Alpine is installed, installing it when needed. */
export async function ensureAlpine() {
	if (!globalThis.Executor) {
		throw new Error("The Alpine terminal is not available on this device");
	}
	if (!globalThis.Terminal?.isInstalled || (await Terminal.isInstalled()))
		return;
	const { default: terminalManager } = await import(
		"components/terminal/terminalManager"
	);
	const result = await terminalManager.checkAndInstallTerminal();
	if (!result.success) {
		throw new Error(result.error || "Alpine terminal is not installed");
	}
}

export function stripAnsi(text) {
	return String(text).replace(
		/\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007]*\u0007|\r/g,
		"",
	);
}
