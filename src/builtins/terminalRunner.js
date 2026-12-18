import { loadTerminalManager } from "components/terminal/loader";
import toast from "components/toast";
import { addedFolder } from "lib/openFolder";
import platform from "lib/platform";

const CONNECT_TIMEOUT = 20000;

/**
 * Opens a new Alpine (proot) terminal and types the command into it.
 * @param {string} command
 * @param {object} [options]
 * @param {string} [options.name] terminal tab name
 * @param {boolean} [options.inProject] cd into the open project folder first
 */
export default async function runInTerminal(command, options = {}) {
	if (!platform.localExecution) {
		toast("The Alpine terminal is not available on this device");
		return null;
	}
	try {
		const terminalManager = await loadTerminalManager();
		const terminal = await terminalManager.createServerTerminal({
			name: options.name,
		});
		await waitForConnection(terminal.component);
		const projectPath = options.inProject ? projectPathInTerminal() : null;
		const prefix = projectPath
			? `cd '${projectPath.replace(/'/g, "'\\''")}' && `
			: "";
		terminal.component.write(`${prefix}${command}\r`);
		return terminal;
	} catch (error) {
		console.error("Failed to run command in terminal:", error);
		toast(`Terminal error: ${error.message || error}`);
		return null;
	}
}

/**
 * Path of the first open folder as seen from inside the Alpine environment,
 * or null when the folder is not reachable from the terminal (SAF/remote).
 */
export function projectPathInTerminal() {
	const url = addedFolder[0]?.url;
	if (!url?.startsWith("file://")) return null;
	const path = decodeURIComponent(url.slice("file://".length));
	const publicMatch =
		/^\/data\/(?:user\/0|data)\/[^/]+\/files(\/public.*)$/.exec(path);
	if (publicMatch) return publicMatch[1];
	const alpineMatch =
		/^\/data\/(?:user\/0|data)\/[^/]+\/files\/alpine(\/.*)$/.exec(path);
	if (alpineMatch) return alpineMatch[1];
	if (/^\/(sdcard|storage)\//.test(path)) return path;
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
