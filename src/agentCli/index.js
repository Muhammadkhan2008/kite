import sidebarApps from "sidebarApps";
import clis from "./clis";
import createPanel from "./panel";
import runner from "./runner";

const mounted = new Set();

/**
 * Agent CLIs: a sidebar chat appears for each installed CLI and goes away
 * when it is removed.
 */
export default { clis, runner, mount, open };

function mount() {
	sync(runner.installed());
	runner.onChange(sync);
}

function open(cli) {
	sync(runner.installed());
	sidebarApps.open(`kite-cli-${cli.id}`);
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
