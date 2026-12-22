import sidebarApps from "sidebarApps";
import { askWorkspace } from "agent/workspace";
import { getProvider } from "ai/providers";
import terminalPanel from "components/terminalPanel";
import toast from "components/toast";
import clis from "./clis";
import createPanel from "./panel";
import runner from "./runner";

const mounted = new Set();

/**
 * Agent CLIs: a sidebar chat appears for each installed CLI and goes away
 * when it is removed.
 */
export default { clis, runner, mount, open, openTerminal };

function mount() {
	sync(runner.installed());
	runner.onChange(sync);
}

function open(cli) {
	sync(runner.installed());
	sidebarApps.open(`kite-cli-${cli.id}`);
}

/** Opens the CLI's own full-screen interface in the terminal panel. */
async function openTerminal(cli) {
	const missing = runner.missingKey(cli);
	if (missing) {
		toast(
			missing.startsWith("token:")
				? "Add a GitHub token in Dev Tools › Tokens first"
				: `Add your ${getProvider(missing)?.name || missing} key first`,
		);
		acode.exec(
			"open",
			missing.startsWith("token:") ? "dev-tools" : "ai-settings",
		);
		return;
	}
	let command;
	try {
		const workspace = await askWorkspace();
		command = await runner.terminalCommand(cli, runner.projectPath(workspace));
	} catch (error) {
		toast(error?.message || String(error));
		return;
	}
	await terminalPanel.run(`clear; ${command}`);
}

function sync(ids) {
	for (const cli of clis) {
		const id = `kite-cli-${cli.id}`;
		if (ids.includes(cli.id) && !mounted.has(id)) {
			sidebarApps.add(...createPanel(cli));
			mounted.add(id);
		} else if (!ids.includes(cli.id) && mounted.has(id)) {
			sidebarApps.remove(id);
			mounted.delete(id);
		}
	}
}
