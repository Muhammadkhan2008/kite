import "./detail.scss";
import { getProvider } from "ai/providers";
import Page from "components/page";
import actionStack from "lib/actionStack";
import runner from "./runner";

/**
 * Extension page for one agent CLI, like an extension's page in VS Code:
 * what it is, which key it uses and the buttons to install and open it.
 * @param {import("./clis").AgentCli} cli
 * @param {{install: () => Promise<void>, open: () => void, terminal: () => void, remove: () => Promise<void>, busy: () => string}} actions
 */
export default function cliDetail(cli, actions) {
	const page = Page(cli.name);
	const $actions = <div className="cli-detail-actions" />;
	const $status = <small className="cli-detail-status" />;
	let drawn = "";

	page.body = (
		<main className="main scroll cli-detail">
			<header>
				<span className={`cli-badge large kite-cli-${cli.id}`} />
				<div>
					<h1>{cli.name}</h1>
					<small>
						{cli.vendor} · <span className="cli-official">Official CLI</span>
					</small>
				</div>
			</header>
			<p>{cli.description}</p>
			{$actions}
			{$status}
			<section>
				<h2>Works with</h2>
				<p>{keysText(cli)}</p>
				<h2>What it does on its own</h2>
				<p>
					{cli.policy} Kite's "Ask first" setting covers only the Kite agent.
					For step-by-step approval, run it in the terminal.
				</p>
				<h2>Two ways to use it</h2>
				<ul>
					<li>
						<strong>Sidebar chat:</strong> type a task; the CLI edits files in
						the open folder and the reply streams back.
					</li>
					<li>
						<strong>Terminal:</strong> its own full-screen interface in the
						terminal panel, exactly like on a computer.
					</li>
				</ul>
				<h2>Details</h2>
				<p className="cli-detail-meta">
					npm {cli.npm}
					<br />
					{cli.homepage}
				</p>
			</section>
		</main>
	);

	const off = runner.onChange(render);
	const timer = setInterval(render, 700);
	actionStack.push({ id: `cli-${cli.id}`, action: page.hide });
	page.onhide = () => {
		actionStack.remove(`cli-${cli.id}`);
		off();
		clearInterval(timer);
	};
	app.append(page);
	render();
	runner.verify(cli).then(render);
	return page;

	function render() {
		const busy = actions.busy();
		const ready = runner.isInstalled(cli);
		$status.textContent = busy || (ready ? "Installed in Alpine" : "");
		// A button that is replaced under the finger would not get the tap.
		const look = `${!!busy} ${ready}`;
		if (look === drawn) return;
		drawn = look;
		if (busy) {
			$actions.replaceChildren(
				<button type="button" className="cli-detail-btn" disabled>
					Installing…
				</button>,
			);
			return;
		}
		$actions.replaceChildren(
			...(ready
				? [
						button("Chat in sidebar", true, () => {
							page.hide();
							actions.open();
						}),
						button("Run in terminal", false, () => {
							page.hide();
							actions.terminal();
						}),
						button("Uninstall", false, actions.remove),
					]
				: [button("Install", true, actions.install)]),
		);
	}
}

function button(label, primary, onclick) {
	return (
		<button
			type="button"
			className={`cli-detail-btn${primary ? " primary" : ""}`}
			onclick={onclick}
		>
			{label}
		</button>
	);
}

function keysText(cli) {
	if (cli.token) return "A GitHub token (Dev Tools › Tokens).";
	const names = cli.providers.map((id) => getProvider(id)?.name || id);
	return `${names.join(", ")} key. Kite uses the key you already added in AI settings.`;
}
