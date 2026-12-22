import "./style.scss";
import clearLine from "components/terminal/clearLine";
import waitForConnection from "components/terminal/connected";
import { loadTerminalManager } from "components/terminal/loader";
import toast from "components/toast";
import platform from "lib/platform";
import sessions from "./sessions";
import state from "./state";

const HEIGHT_KEY = "kite.terminalPanel.height";
const MIN_HEIGHT = 120;
const DEFAULT_HEIGHT = 0.4;

/** @type {HTMLElement|null} */
let $panel = null;
/** @type {HTMLElement|null} */
let $body = null;
let opening = null;

/**
 * VS Code style terminal docked under the editor. It keeps its shell when
 * hidden, so a second "Run" reuses it.
 */
const terminalPanel = {
	get isOpen() {
		return !!$panel?.isConnected && !$panel.hidden;
	},
	open,
	hide,
	toggle() {
		return terminalPanel.isOpen ? hide() : open();
	},
	run,
	restart,
};

export default terminalPanel;

/**
 * Shows the panel and starts its shell if needed.
 * @returns {Promise<import("components/terminal/terminal").default|null>}
 */
async function open() {
	if (!platform.localExecution) {
		toast("The Alpine terminal is not available on this device");
		return null;
	}
	const $main = document.querySelector("#root > main");
	if (!$main) return null;
	createPanel($main);
	$panel.hidden = false;
	$main.classList.add("kite-has-panel");
	opening ??= (sessions.count ? Promise.resolve() : sessions.add()).finally(
		() => {
			opening = null;
		},
	);
	await opening;
	const component = state.component;
	requestAnimationFrame(() => component?.fitAndResizeTerminal?.());
	return component;
}

/**
 * Hides the panel without moving focus to the editor, so a closed keyboard
 * stays closed. A keyboard open for the terminal closes with it.
 */
function hide() {
	if (!$panel) return;
	const active = document.activeElement;
	if (active instanceof HTMLElement && $panel.contains(active)) active.blur();
	$panel.hidden = true;
	state.focused = false;
	$panel.parentElement?.classList.remove("kite-has-panel");
}

/**
 * Types a command into the panel's shell.
 * @param {string} command
 * @returns {Promise<boolean>} false when nothing was run
 */
async function run(command) {
	// Ctrl+C clears a half-typed line in a shell that was already there. A new
	// shell gets none: it would also throw away the `cd` into the project that
	// was just typed for it.
	const fresh = !!opening || !sessions.count;
	const component = await open();
	if (!component) return false;
	if (!(await waitForConnection(component))) {
		toast("The terminal is not connected. Nothing was run; tap Restart.");
		return false;
	}
	if (!fresh) await clearLine(component);
	component.write(`${command}\r`);
	state.focused = true;
	component.focus();
	return true;
}

async function restart() {
	await sessions.restartActive();
}

function createPanel($main) {
	if ($panel?.isConnected) return;
	$body = <div className="kite-panel-body terminal-content"></div>;
	const $tabs = <div className="kite-panel-tabs"></div>;
	const $handle = <div className="kite-panel-handle"></div>;
	$panel = (
		<section className="kite-terminal-panel">
			{$handle}
			<div className="kite-panel-bar">
				{$tabs}
				<button
					type="button"
					className="icon replay"
					title="Restart"
					onclick={restart}
				></button>
				<button
					type="button"
					className="icon add"
					title="New terminal tab"
					onclick={() => sessions.add()}
				></button>
				<button
					type="button"
					className="icon delete_outline"
					title="Close this terminal"
					onclick={() => sessions.closeActive()}
				></button>
				<button
					type="button"
					className="icon launchopen_in_new"
					title="New full-screen terminal (a separate shell)"
					aria-label="New full-screen terminal"
					onclick={openTab}
				></button>
				<button
					type="button"
					className="icon clearclose"
					title="Hide"
					onclick={hide}
				></button>
			</div>
			{$body}
		</section>
	);
	$panel.hidden = true;
	$main.append($panel);
	sessions.attach($tabs, $body, hide);
	setHeight(Number(localStorage.getItem(HEIGHT_KEY)) || 0);
	$panel.addEventListener("focusin", () => {
		state.focused = true;
	});
	$panel.addEventListener("pointerdown", () => {
		state.focused = true;
	});
	document.addEventListener("focusin", (event) => {
		const target = event.target;
		if ($panel.contains(target)) return;
		if (target.closest?.("#quick-tools, footer")) return;
		state.focused = false;
	});
	dragToResize($handle, $main);
	if (typeof ResizeObserver === "function") {
		new ResizeObserver(() => {
			state.component?.fitAndResizeTerminal?.();
			sessions.reveal();
		}).observe($body);
	}
}

function dragToResize($handle, $main) {
	$handle.addEventListener("pointerdown", (event) => {
		event.preventDefault();
		$handle.setPointerCapture(event.pointerId);
		const bottom = $main.getBoundingClientRect().bottom;
		const move = (e) => setHeight(bottom - e.clientY);
		const up = () => {
			$handle.removeEventListener("pointermove", move);
			$handle.removeEventListener("pointerup", up);
			$handle.removeEventListener("pointercancel", up);
			localStorage.setItem(HEIGHT_KEY, String($panel.offsetHeight));
		};
		$handle.addEventListener("pointermove", move);
		$handle.addEventListener("pointerup", up);
		$handle.addEventListener("pointercancel", up);
	});
}

function setHeight(px) {
	const total = $panel.parentElement?.clientHeight || window.innerHeight;
	const height = px || Math.round(total * DEFAULT_HEIGHT);
	const max = Math.max(MIN_HEIGHT, total - 80);
	$panel.style.height = `${Math.min(max, Math.max(MIN_HEIGHT, height))}px`;
}

/**
 * Opens a new, separate shell as a full-screen editor tab. The panel's own
 * shells keep running.
 */
async function openTab() {
	const terminalManager = await loadTerminalManager();
	hide();
	await terminalManager.createServerTerminal();
}
