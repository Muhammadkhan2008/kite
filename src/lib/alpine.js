import { openRequestReader } from "lib/kiteOpen";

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
 * The whole command runs only after entering the folder; if that fails,
 * nothing of it runs (not even the part after a `;`).
 */
export function inFolder(command, folder) {
	if (!folder) return command;
	const quoted = `'${folder.replace(/'/g, "'\\''")}'`;
	return `if cd ${quoted}; then\n${command}\nelse echo "Kite: could not open ${folder.replace(/["$`\\]/g, "")}. Nothing was run." >&2; fi`;
}

/**
 * Starts a script and returns its process id and a promise of the exit code.
 * `opened` collects what Kite reported for each `kite <path>` the script ran.
 * @param {string} script
 * @param {(text: string) => void} onOutput
 * @returns {Promise<{id: string, done: Promise<number>, opened: Array<Promise<{ok: boolean, message: string}>>}>}
 */
export async function start(script, onOutput) {
	const opened = [];
	const readRequests = openRequestReader((result) => opened.push(result));
	let finish;
	const done = new Promise((resolve) => {
		finish = resolve;
	});
	const id = await Executor.BackgroundExecutor.start(
		`sh -c ${quote(`export KITE_BACKGROUND=1\n${script}\n`)}`,
		(type, data) => {
			if (type === "exit") finish(Number(data));
			// Android sends one line at a time, without its line break.
			else onOutput(stripAnsi(readRequests(`${data}\n`)));
		},
		true,
	);
	return { id, done, opened };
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

/**
 * Asks Alpine to end a process.
 * @returns {Promise<boolean>} false when the request itself failed
 */
export function stop(id) {
	return Promise.resolve()
		.then(() => Executor.BackgroundExecutor.stop(id))
		.then(
			() => true,
			() => false,
		);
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
