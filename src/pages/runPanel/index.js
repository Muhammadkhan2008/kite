import "./style.scss";
import servers from "runPanel/servers";
import detectTasks from "runPanel/tasks";
import { askWorkspace } from "agent/workspace";
import Page from "components/page";
import toast from "components/toast";
import confirm from "dialogs/confirm";
import prompt from "dialogs/prompt";
import select from "dialogs/select";
import actionStack from "lib/actionStack";
import platform from "lib/platform";
import helpers from "utils/helpers";
import createCard from "./card";

/** Servers whose output is shown. */
const expanded = new Set();

/**
 * Run panel: the servers Kite started, with their project, folder, command,
 * port, status and output. Stop and Restart act only on that one server.
 * @param {{task?: import("runPanel/tasks").ProjectTask}} [options] start this
 * task when the panel opens
 */
export default function runPanel({ task } = {}) {
	const page = Page("Run");
	const $list = <section className="rp-list" />;
	const cards = new Map();
	let frame = 0;

	page.body = (
		<main className="main scroll run-panel">
			<div className="rp-actions">
				<button type="button" className="rp-primary" onclick={runProjectTask}>
					<span className="icon play_arrow" /> Run project
				</button>
				<button type="button" onclick={serveStatic}>
					<span className="icon public" /> Serve static files
				</button>
				<button type="button" onclick={runCustom}>
					<span className="icon terminal" /> Custom command
				</button>
			</div>
			{$list}
			<p className="rp-note">
				Servers listen on 127.0.0.1 inside this phone. Stop ends only the server
				on that card, never other apps or terminals.
			</p>
		</main>
	);

	const unsubscribe = servers.onChange(schedule);
	actionStack.push({ id: "run-panel", action: page.hide });
	page.onhide = () => {
		unsubscribe();
		cancelAnimationFrame(frame);
		actionStack.remove("run-panel");
	};
	app.append(page);
	render();
	if (task) launch(task);
	return page;

	function schedule() {
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(render);
	}

	function render() {
		const list = servers.list();
		if (!list.length) {
			$list.replaceChildren(
				<p className="rp-empty">
					Nothing is running. Start your project above; it shows up here with
					its address, status and output.
				</p>,
			);
			return;
		}
		// Output arrives line by line: only a card whose buttons change is new.
		const shown = list.map((server) => {
			const open = expanded.has(server.id);
			const state = `${server.status}|${server.startedAt}|${server.url}|${open}`;
			let card = cards.get(server.id);
			if (card?.state !== state) {
				const actions = { restart, stop, toggle };
				card = { state, ...createCard(server, open, actions) };
				cards.set(server.id, card);
			}
			return card;
		});
		for (const $child of [...$list.children]) {
			if (!shown.some(({ $el }) => $el === $child)) $child.remove();
		}
		shown.forEach(({ $el, showOutput }, index) => {
			if ($list.children[index] !== $el)
				$list.insertBefore($el, $list.children[index] || null);
			showOutput();
		});
	}

	function toggle(server) {
		if (!expanded.delete(server.id)) expanded.add(server.id);
		render();
	}

	async function runProjectTask() {
		const workspace = await currentWorkspace();
		if (!workspace) return;
		const tasks = (await detectTasks(workspace.url)).filter(
			(item) => item.port,
		);
		if (!tasks.length) {
			toast("No server found in this project. Use Custom command.");
			return;
		}
		const index =
			tasks.length === 1
				? 0
				: await select(
						"Start",
						tasks.map((item, i) => [i, item.label]),
					);
		if (index === undefined || index === null) return;
		launch(tasks[index], workspace);
	}

	async function serveStatic() {
		launch({ command: "", label: "Static files", port: 8080, kind: "static" });
	}

	async function runCustom() {
		const command = await prompt("Command", "npm run dev", "text");
		if (!command) return;
		const port = await prompt("Port it listens on", "3000", "number", {
			test: (value) => Number.isInteger(+value) && value > 0 && value < 65_536,
		});
		if (!port) return;
		launch({ command, label: command, port, kind: "server" });
	}

	async function launch(item, known) {
		if (item.kind !== "static" && !platform.localExecution) {
			toast("Servers need the Alpine terminal on this device.");
			return;
		}
		const workspace = known || (await currentWorkspace(item.kind !== "static"));
		if (!workspace) return;
		let port = item.port;
		for (;;) {
			try {
				const { server, reused } = await servers.start({
					project: workspace.name,
					projectUrl: workspace.url,
					cwd: workspace.terminalPath,
					command: item.command,
					kind: item.kind,
					port,
				});
				expanded.add(server.id);
				if (reused) toast("Already running. Showing the same server.");
				render();
				return;
			} catch (error) {
				if (error.code !== "port-busy" && error.code !== "port-owned") {
					toast(helpers.errorMessage(error));
					return;
				}
				const next = await servers.freePort(port + 1);
				const ok = await confirm(
					"Port in use",
					`${error.message}\n\nUse port ${next} instead?`,
				);
				if (!ok) return;
				port = next;
			}
		}
	}

	async function restart(server) {
		try {
			await servers.restart(server.id);
		} catch (error) {
			toast(helpers.errorMessage(error));
		}
	}

	async function stop(server) {
		const ok = await servers.stop(server.id);
		if (!ok) toast("Kite could not confirm the server stopped.");
	}
}

async function currentWorkspace(needsTerminal = true) {
	try {
		const workspace = await askWorkspace();
		if (needsTerminal && !workspace.terminalPath) {
			toast(`"${workspace.name}" is not reachable from the terminal.`);
			return null;
		}
		return workspace;
	} catch (error) {
		toast(helpers.errorMessage(error));
		return null;
	}
}
