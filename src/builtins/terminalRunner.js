import { projectFolder, toTerminalPath } from "agent/workspace";
import { loadTerminalManager } from "components/terminal/loader";
import toast from "components/toast";
import { inFolder } from "lib/alpine";
import platform from "lib/platform";

const CONNECT_TIMEOUT = 20000;

/**
 * Opens a new Alpine (proot) terminal and types the command into it.
 * @param {string} command
 * @param {object} [options]
 * @param {string} [options.name] terminal tab name
 * @param {boolean} [options.inProject] cd into the open project folder first
 * @param {string|null} [options.cwd] folder inside Alpine to cd into first
 * @param {boolean} [options.reuse] type into the open terminal with this name
 */
export default async function runInTerminal(command, options = {}) {
	if (!platform.localExecution) {
		toast("The Alpine terminal is not available on this device");
		return null;
	}
	const projectPath =
		options.cwd || (options.inProject ? projectPathInTerminal() : null);
	if (options.inProject && !projectPath) {
		toast("This project is not reachable from the terminal. Nothing was run.");
		return null;
	}
	try {
		const terminalManager = await loadTerminalManager();
		let terminal = options.reuse
			? findOpenTerminal(terminalManager, options.name)
			: null;
		if (terminal) {
			terminal.file.makeActive();
			terminal.component.write("\x03");
		} else {
			terminal = await terminalManager.createServerTerminal({
				name: options.name,
			});
			await waitForConnection(terminal.component);
		}
		terminal.component.write(`${inFolder(command, projectPath)}\r`);
		return terminal;
	} catch (error) {
		console.error("Failed to run command in terminal:", error);
		toast(`Terminal error: ${error.message || error}`);
		return null;
	}
}

/**
 * Path of the chosen project folder as seen from inside the Alpine environment,
 * or null when the folder is not reachable from the terminal (SAF/remote).
 */
export function projectPathInTerminal() {
	return toTerminalPath(projectFolder()?.url);
}

function findOpenTerminal(terminalManager, name) {
	if (!name) return null;
	for (const terminal of terminalManager.getAllTerminals().values()) {
		if (
			terminal.name === name &&
			terminal.component?.isConnected &&
			editorManager.files.includes(terminal.file)
		) {
			return terminal;
		}
	}
	return null;
}

function waitForConnection(component) {
	return new Promise((resolve) => {
		const started = Date.now();
		const check = () => {
			if (component.isConnected || Date.now() - started > CONNECT_TIMEOUT) {
				setTimeout(resolve, 300);
				return;
			}
			setTimeout(check, 200);
		};
		check();
	});
}
