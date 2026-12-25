import "./style.scss";
import createActions from "devTools/actions";
import vault, { TOKEN_KINDS } from "devTools/vault";
import Page from "components/page";
import terminalPanel from "components/terminalPanel";
import cloneProject from "git/cloneProject";
import actionStack from "lib/actionStack";
import platform from "lib/platform";

/**
 * Dev Tools: one place to set up GitHub, Docker, offline AI, servers and the
 * tokens they need. Every button types a script into the terminal panel.
 */
export default function devTools() {
	const page = Page("Dev Tools");
	page.classList.add("dev-tools-page");
	const actions = createActions(runInPanel);
	const $tokens = <section className="dt-card" />;
	const $servers = <section className="dt-card" />;

	page.body = (
		<main className="main scroll dev-tools">
			<p className="dt-intro">
				Commands run in the terminal panel. Tokens stay on this device and reach
				the terminal through a private file that is deleted at once.
			</p>
			{!platform.localExecution && (
				<p className="dt-warning">
					The Alpine terminal is not available on this device.
				</p>
			)}
			{card(
				"cloud_download",
				"Install anything",
				"Any Alpine package, plus pip and npm. Missing commands offer to install themselves.",
				[
					["Install a package", actions.installAnything, true],
					["Search", () => actions.searchPackages()],
				],
			)}
			{card("github", "GitHub CLI", "Sign in, clone and push with gh.", [
				["Sign in", actions.githubLogin, true],
				[
					"Clone repo",
					() => {
						page.hide();
						void cloneProject();
					},
				],
				["My repos", actions.githubRepos],
				["Git name & email", actions.githubIdentity],
				["Status", actions.githubStatus],
			])}
			{card(
				"laptop_chromebook",
				"Docker CLI",
				"Docker needs a Linux server; the phone runs the client.",
				[
					["Install", actions.dockerInstall, true],
					["Use a server", actions.dockerServer],
					["Docker Hub login", actions.dockerLogin],
				],
			)}
			{card(
				"brain",
				"Offline AI (Ollama)",
				"Download a model and use Kite AI without internet.",
				[
					[
						"Open Offline AI",
						() => {
							page.hide();
							acode.exec("open", "offline-ai");
						},
						true,
					],
				],
			)}
			{$servers}
			{$tokens}
		</main>
	);

	const off = vault.onChange(render);
	render();
	actionStack.push({ id: "dev-tools", action: page.hide });
	page.onhide = () => {
		off();
		actionStack.remove("dev-tools");
	};
	app.append(page);
	return page;

	function render() {
		$servers.replaceChildren(...serverCard(actions));
		$tokens.replaceChildren(...tokenCard(actions));
	}

	async function runInPanel(script) {
		page.hide();
		return terminalPanel.run(`clear; ${script}`);
	}
}

function card(icon, title, text, buttons) {
	return (
		<section className="dt-card">
			{head(icon, title, text)}
			<div className="dt-actions">
				{buttons.map(([label, onclick, primary]) => (
					<button
						type="button"
						className={primary ? "dt-btn primary" : "dt-btn"}
						onclick={() => onclick()}
					>
						{label}
					</button>
				))}
			</div>
		</section>
	);
}

function head(icon, title, text) {
	return (
		<div className="dt-head">
			<span className={`icon ${icon}`} aria-hidden="true" />
			<div>
				<strong>{title}</strong>
				<small>{text}</small>
			</div>
		</div>
	);
}

function serverCard(actions) {
	const list = vault.servers();
	return [
		head("terminal", "VPS & SSH", "Save servers, connect and share your key."),
		<ul className="dt-list">
			{list.map((server) => (
				<li>
					<button type="button" onclick={() => actions.serverMenu(server)}>
						<strong>{server.name}</strong>
						<small>
							{server.user}@{server.host}
							{server.port !== 22 ? `:${server.port}` : ""}
						</small>
					</button>
				</li>
			))}
		</ul>,
		<div className="dt-actions">
			<button
				type="button"
				className="dt-btn primary"
				onclick={() => actions.addServer()}
			>
				Add server
			</button>
			<button type="button" className="dt-btn" onclick={actions.sshKey}>
				My SSH key
			</button>
		</div>,
	];
}

function tokenCard(actions) {
	return [
		head(
			"vpn_key",
			"Tokens",
			"For the programs in the terminal. Tap to add, change or remove.",
		),
		<ul className="dt-list">
			{TOKEN_KINDS.map((kind) => {
				const token = vault.getToken(kind.id);
				return (
					<li>
						<button type="button" onclick={() => actions.changeToken(kind.id)}>
							<strong>{kind.name}</strong>
							<small>{token ? vault.mask(token) : "Not set"}</small>
						</button>
					</li>
				);
			})}
		</ul>,
	];
}
