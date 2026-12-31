import toast from "components/toast";
import alert from "dialogs/alert";
import confirm from "dialogs/confirm";
import loader from "dialogs/loader";
import { capture, ensureAlpine } from "lib/alpine";
import bridge from "./index";

const CONNECT = "bridge-connect";
const OUTSIDE = "bridge-outside";
const COMMAND = "bridge-command";

/** The rows of the AI Agent settings about agents that run in a terminal. */
export function bridgeItems(category) {
	return [
		{
			key: CONNECT,
			text: "Connect agents in the terminal",
			icon: "terminal",
			info: "Lets Claude Code, Codex, Qwen, Hermes, Gemini, OpenCode and others open files, folders and previews in Kite and use your connectors and skills. It happens by itself when you start one in the terminal.",
			chevron: true,
			category,
		},
		{
			key: OUTSIDE,
			text: "Allow Termux and other apps",
			icon: "compare_arrows",
			info: "An app you give the command to can open your files in Kite. Commands it wants to run are asked about.",
			checkbox: bridge.outsideAllowed,
			category,
		},
		{
			key: COMMAND,
			text: "Command for Termux",
			icon: "copy",
			info: "Copies it. Paste it into Termux once.",
			chevron: true,
			hidden: !bridge.outsideAllowed,
			category,
		},
	];
}

/**
 * @param {string} key
 * @param {any} value
 * @param {() => void} reopen shows the settings again with the new state
 * @returns {Promise<boolean>} true when the row was one of these
 */
export async function onBridgeItem(key, value, reopen) {
	if (key === CONNECT) await connect();
	else if (key === COMMAND) await copyCommand();
	else if (key === OUTSIDE) {
		if (value) await allow();
		else await bridge.disconnectOutside();
		reopen();
	} else return false;
	return true;
}

async function connect() {
	loader.create("Connecting", "Looking for agents in the terminal…");
	let text;
	try {
		await ensureAlpine();
		await bridge.start();
		const { code, output } = await capture("kite connect 2>&1");
		text = output.trim();
		if (!code) {
			text += "\n\nStart the agent again, then ask it to open a file in Kite.";
		}
	} catch (error) {
		text = `${error?.message || error}`;
	} finally {
		loader.destroy();
	}
	alert("Agents in the terminal", text);
}

async function allow() {
	const yes = await confirm(
		"Allow Termux and other apps",
		"The app you give the command to can open files and folders in Kite and see which files are open and what you selected. It cannot run anything without asking you. Turning this off locks it out at once.",
	);
	if (!yes) return;
	await bridge.connectOutside();
	await copyCommand();
}

async function copyCommand() {
	try {
		Bridge.clipboard.copy(await bridge.connectOutside());
		toast("Copied. Paste it into Termux and press Enter.", 5000);
	} catch (error) {
		alert("Termux", `${error?.message || error}`);
	}
}
