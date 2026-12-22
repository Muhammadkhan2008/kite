import servers from "runPanel/servers";
import toast from "components/toast";
import appSettings from "lib/settings";
import browser from "native/browser";

const STATUS = {
	starting: "Starting…",
	ready: "Running",
	stopped: "Stopped",
	"stop-unconfirmed": "Stop not confirmed",
};
/** Pixels from the end that still count as reading the newest line. */
const NEAR_END = 24;

/**
 * One server on the Run page.
 * @param {object} server
 * @param {boolean} open whether its output is shown
 * @param {Record<"restart"|"stop"|"toggle", (server: object) => void>} actions
 * @returns {{$el: HTMLElement, showOutput: () => void}}
 */
export default function createCard(server, open, actions) {
	const live = server.status === "starting" || server.status === "ready";
	const unconfirmed = server.status === "stop-unconfirmed";
	const $log = <pre className="rp-log"></pre>;
	const $el = (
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
				<span className="rp-status">
					{STATUS[server.status] || `Exited (${server.exitCode})`}
				</span>
			</header>
			<div className="rp-meta">
				<code>{server.url}</code>
				<small>started {new Date(server.startedAt).toLocaleTimeString()}</small>
			</div>
			<div className="rp-buttons">
				<button type="button" disabled={!live} onclick={() => openUrl(server)}>
					Open
				</button>
				<button type="button" onclick={() => copy(server.url)}>
					Copy URL
				</button>
				<button
					type="button"
					disabled={unconfirmed}
					onclick={() => actions.restart(server)}
				>
					Restart
				</button>
				{unconfirmed ? (
					<button
						type="button"
						className="danger"
						onclick={() => actions.stop(server)}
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
						onclick={() => actions.stop(server)}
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
					onclick={() => actions.toggle(server)}
				>
					{open ? "Hide output" : "Output"}
				</button>
			</div>
			{open ? $log : ""}
		</article>
	);
	return { $el, showOutput };

	/** Follows the newest line, unless the user scrolled up to read. */
	function showOutput() {
		if (!open) return;
		const text = server.log.join("\n");
		if ($log.textContent === text) return;
		const left = $log.scrollHeight - $log.clientHeight - $log.scrollTop;
		$log.textContent = text;
		if (left < NEAR_END) $log.scrollTop = $log.scrollHeight;
	}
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
