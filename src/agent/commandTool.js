import * as alpine from "lib/alpine";
import platform from "lib/platform";
import { NO_FOLDER, start as startOnVm } from "vm/remote";

const MAX_OUTPUT = 12000;
const NO_CWD = "__KITE_CWD_FAILED";

/** @type {import("./tools").AgentTool} */
export default {
	name: "run_command",
	description: ({ vm }) =>
		`Run a shell command ${vm ? `on the user's VM "${vm.name}" (Linux, over SSH)` : "in Alpine Linux (proot)"} inside the workspace folder and return its output and exit code. It already starts in that folder. The user watches the output live and long output is cut for you, so do not pipe it into tail or head. Use for builds, tests, git, package installs (${vm ? "sudo apt-get install -y" : "apk add"}, npm install, pip install). Not for servers or anything that never exits: use ${vm ? "background_start" : "start_in_terminal"} for those.`,
	risk: "command",
	parameters: {
		type: "object",
		properties: {
			command: { type: "string", description: "Shell command" },
			timeout: {
				type: "number",
				description: "Seconds before it is stopped, 5-600. Default 120",
			},
		},
		required: ["command"],
	},
	title: (args) => `$ ${args.command}`,
	run: ({ command, timeout }, context) =>
		runShell(command, { ...context, timeout }),
};

/**
 * Runs a command where the agent works, in the project folder. Refuses to run
 * anywhere else: a missing or unreachable folder is an error, never a silent
 * fallback.
 * @param {string} command
 * @param {import("./tools").ToolContext & {timeout?: number, onOutput?: (text: string) => void}} context
 * @returns {Promise<string>} exit code and output, for the model
 */
export async function runShell(
	command,
	{ workspace, signal, onOutput, timeout = 120 },
) {
	const seconds = Math.min(600, Math.max(5, Math.round(Number(timeout)) || 5));
	const { vm, terminalPath } = workspace;
	const place = vm ? `${vm.folder} on ${vm.name}` : terminalPath;
	const begin = vm ? beginOnVm : beginHere;
	const output = { text: "", cut: 0 };
	const running = await begin(workspace, command, seconds, (text) => {
		onOutput?.(text);
		output.text += text;
		if (output.text.length <= MAX_OUTPUT * 4) return;
		output.cut += output.text.length - MAX_OUTPUT * 2;
		output.text = output.text.slice(-MAX_OUTPUT * 2);
	});
	const code = await untilExit(running, signal, command);
	if (code === NO_FOLDER && (vm || output.text.includes(NO_CWD))) {
		throw new Error(
			vm
				? `Nothing was run: the folder ${place} does not exist. Make it, or tell the user to choose another one in Settings › AI Agent › Cloud VMs.`
				: `Nothing was run: could not enter ${place}. The folder may have been moved or storage access was removed. Reconnect the folder, then try again.`,
		);
	}
	// `kite <path>` in the command: report what the editor actually did.
	const opened = (await Promise.all(running.opened || [])).map(
		(result) => `\nKite: ${result.message}`,
	);
	let text = output.text.trimEnd();
	if (text.length > MAX_OUTPUT) {
		output.cut += text.length - MAX_OUTPUT;
		text = `… (${output.cut} chars cut)\n${text.slice(-MAX_OUTPUT)}`;
	}
	const timedOut = code === 124 ? " (timed out)" : "";
	return `exit code: ${code}${timedOut} (in ${place})\n${text || "(no output)"}${opened.join("")}`;
}

function beginOnVm({ vm }, command, timeout, onOutput) {
	return startOnVm(vm, command, { timeout, onOutput });
}

async function beginHere({ name, terminalPath: cwd }, command, timeout, read) {
	if (!platform.localExecution || !globalThis.Executor) {
		throw new Error("The Alpine terminal is not available on this device");
	}
	if (!cwd) {
		throw new Error(
			`Nothing was run: the project "${name}" is not reachable from the terminal (opened with the Android folder picker or over a network). Open it from phone storage, then try again.`,
		);
	}
	await alpine.ensureAlpine();
	const { quote } = alpine;
	const script = `cd ${quote(cwd)} || { echo ${NO_CWD}; exit ${NO_FOLDER}; }\ntimeout ${timeout} sh -c ${quote(command)} 2>&1`;
	const { id, done, opened } = await alpine.start(script, read);
	return {
		done,
		opened,
		async stop() {
			const sent = await alpine.stop(id);
			const exited = await Promise.race([
				done.then(() => true),
				new Promise((resolve) => setTimeout(resolve, 3000, false)),
			]);
			return sent && exited;
		},
	};
}

/**
 * Waits for the process. On Stop it ends the process and waits for the exit;
 * when the exit cannot be confirmed the error says so (`unconfirmed`).
 */
async function untilExit({ done, stop }, signal, label) {
	if (!signal) return done;
	let onAbort;
	const aborted = new Promise((resolve) => {
		onAbort = resolve;
		if (signal.aborted) resolve();
		else signal.addEventListener("abort", onAbort, { once: true });
	});
	const winner = await Promise.race([
		done.then((code) => ({ code })),
		aborted.then(() => null),
	]).finally(() => signal.removeEventListener("abort", onAbort));
	if (winner) return winner.code;
	const error = Object.assign(new Error("Stopped"), { name: "AbortError" });
	if (await stop()) throw error;
	error.message = `Could not confirm that "${label}" stopped.`;
	throw Object.assign(error, { unconfirmed: true });
}
