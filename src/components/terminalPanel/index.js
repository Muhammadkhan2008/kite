import "./style.scss";
import { loadTerminalManager } from "components/terminal/loader";
import toast from "components/toast";
import platform from "lib/platform";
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
	opening ??= startShell().finally(() => {
		opening = null;
	});
	const component = await opening;
	requestAnimationFrame(() => component?.fitAndResizeTerminal?.());
	return component;
}

function hide() {
	if (!$panel) return;
	$panel.hidden = true;
	state.focused = false;
	$panel.parentElement?.classList.remove("kite-has-panel");
	editorManager.editor?.focus?.();
}

/**
 * Types a command into the panel's shell.
 * @param {string} command
 */
async function run(command) {
	const component = await open();
	if (!component) return false;
	await waitForConnection(component);
	component.write(`\x03${command}\r`);
	state.focused = true;
	component.focus();
	return true;
}

async function restart() {
	const old = state.component;
	state.component = null;
	old?.dispose();
	if ($body) $body.innerHTML = "";
	await open();
}

async function startShell() {
	if (state.component?.terminal) return state.component;
	const terminalManager = await loadTerminalManager();
	const installed = await terminalManager.checkAndInstallTerminal();
	if (!installed?.success) {
		toast(installed?.error || "Terminal is not installed");
		hide();
		return null;
	}
	if (!document.getElementById("acode-terminal-styles")) {
		document.body.append(
			tag("style", {
				id: "acode-terminal-styles",
				textContent: terminalManager.getTerminalStyles(),
			}),
		);
	}
	const { default: TerminalComponent } = await import(
		"components/terminal/terminal"
	);
	const component = new TerminalComponent({ serverMode: true });
	component.mount($body);
	component.onProcessExit = () => {
		if (state.component === component) state.component = null;
		component.dispose();
		hide();
	};
	state.component = component;
	try {
		await component.connectToSession();
	} catch (error) {
		state.component = null;
		component.dispose();
		hide();
		toast(`Terminal failed to start: ${error?.message || error}`);
		return null;
	}
	return component;
}

function createPanel($main) {
	if ($panel?.isConnected) return;
	$body = <div className="kite-panel-body terminal-content"></div>;
	const $handle = <div className="kite-panel-handle"></div>;
	$panel = (
		<section className="kite-terminal-panel">
			{$handle}
			<div className="kite-panel-bar">
				<span className="kite-panel-title">
					<span className="icon square-terminal"></span>Terminal
				</span>
				<button
					type="button"
					className="icon replay"
					title="Restart"
					onclick={restart}
				></button>
				<button
					type="button"
					className="icon add"
					title="Open a terminal tab"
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

async function openTab() {
	const terminalManager = await loadTerminalManager();
	hide();
	await terminalManager.createServerTerminal();
}

function waitForConnection(component) {
	return new Promise((resolve) => {
		const started = Date.now();
		const check = () => {
			if (component.isConnected || Date.now() - started > 20000) {
				setTimeout(resolve, 200);
				return;
			}
			setTimeout(check, 150);
		};
		check();
	});
}
