import "./style.scss";
import servers from "runPanel/servers";
import detectTasks from "runPanel/tasks";
import { getWorkspace } from "agent/workspace";
import Page from "components/page";
import toast from "components/toast";
import confirm from "dialogs/confirm";
import prompt from "dialogs/prompt";
import select from "dialogs/select";
import actionStack from "lib/actionStack";
import platform from "lib/platform";
import appSettings from "lib/settings";
import browser from "native/browser";
import helpers from "utils/helpers";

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
		$list.replaceChildren(...list.map(card));
	}

	function card(server) {
		const live = server.status === "starting" || server.status === "ready";
		const unconfirmed = server.status === "stop-unconfirmed";
		const open = expanded.has(server.id);
		return (
			<article className={`rp-card ${server.status}`}>
				<header>
					<span className="rp-dot" />
					<div className="rp-title">
						<strong>
							{server.kind === "static" ? "Static files" : server.command}
						</strong>
						<small>
							{server.project} · {server.cwd || "built-in server"}
						</small>
					</div>
					<span className="rp-status">{statusText(server)}</span>
				</header>
				<div className="rp-meta">
					<code>{server.url}</code>
					<small>
						started {new Date(server.startedAt).toLocaleTimeString()}
					</small>
				</div>
				<div className="rp-buttons">
					<button
						type="button"
						disabled={!live}
						onclick={() => openUrl(server)}
					>
						Open
					</button>
					<button type="button" onclick={() => copy(server.url)}>
						Copy URL
					</button>
					<button
						type="button"
						disabled={unconfirmed}
						onclick={() => restart(server)}
					>
						Restart
					</button>
					{unconfirmed ? (
						<button
							type="button"
							className="danger"
							onclick={() => stop(server)}
						>
							Retry stop
						</button>
					) : (
						""
					)}
					{unconfirmed ? (
						<button type="button" onclick={() => servers.check(server.id)}>
							Check status
						</button>
					) : live ? (
						<button
							type="button"
							className="danger"
							onclick={() => stop(server)}
						>
							Stop
						</button>
					) : (
						<button type="button" onclick={() => servers.remove(server.id)}>
							Remove
						</button>
					)}
					<button
						type="button"
						className="rp-log-toggle"
						onclick={() => {
							if (open) expanded.delete(server.id);
							else expanded.add(server.id);
							render();
						}}
					>
						{open ? "Hide output" : "Output"}
					</button>
				</div>
				{open ? <pre className="rp-log">{server.log.join("\n")}</pre> : ""}
			</article>
		);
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
		const port = Number(await prompt("Port it listens on", "3000", "number"));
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
		const workspace = await getWorkspace();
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

function statusText(server) {
	return {
		starting: "Starting…",
		ready: "Running",
		exited: `Exited (${server.exitCode})`,
		stopped: "Stopped",
		"stop-unconfirmed": "Stop not confirmed",
	}[server.status];
}

function openUrl(server) {
	if (appSettings.value.previewMode === "browser")
		system.openInBrowser(server.url);
	else browser.open(server.url);
}

function copy(text) {
	Bridge.clipboard.copy(text);
	toast("Copied");
}
