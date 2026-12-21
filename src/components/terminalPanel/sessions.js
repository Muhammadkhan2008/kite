import { loadTerminalManager } from "components/terminal/loader";
import toast from "components/toast";
import state from "./state";

const MAX_SESSIONS = 8;

/**
 * @typedef {object} Session
 * @property {number} id
 * @property {string} name
 * @property {import("components/terminal/terminal").default} component
 * @property {HTMLElement} $el
 */

/** @type {Session[]} */
const sessions = [];
let nextId = 1;
/** Tabs being set up right now: they count toward the limit. */
let starting = 0;
let onEmpty = () => {};
/** @type {HTMLElement|null} */
let $tabs = null;
/** @type {HTMLElement|null} */
let $body = null;

/**
 * The panel's terminal tabs. Each tab is its own Alpine shell; switching
 * keeps every shell running.
 */
export default {
	attach,
	add,
	active,
	closeActive,
	restartActive,
	get count() {
		return sessions.length;
	},
};

/**
 * @param {HTMLElement} tabs where the tab chips go
 * @param {HTMLElement} body where the terminals go
 * @param {() => void} whenEmpty called after the last tab closes
 */
function attach(tabs, body, whenEmpty) {
	$tabs = tabs;
	$body = body;
	onEmpty = whenEmpty;
	render();
}

function active() {
	return sessions.find((session) => session.component === state.component);
}

/**
 * Opens a new shell tab and shows it. A slot is reserved before anything is
 * awaited, so taps at the same time cannot pass the limit together.
 * @param {{name?: string, index?: number}} [place] reuse a closed tab's name
 * and position (Restart)
 * @returns {Promise<Session|null>}
 */
async function add(place = {}) {
	if (sessions.length + starting >= MAX_SESSIONS) {
		toast(`Up to ${MAX_SESSIONS} terminal tabs`);
		return null;
	}
	starting++;
	try {
		return await open(place);
	} finally {
		starting--;
	}
}

async function open({ name, index }) {
	const terminalManager = await loadTerminalManager();
	const installed = await terminalManager.checkAndInstallTerminal();
	if (!installed?.success) {
		toast(installed?.error || "Terminal is not installed");
		return null;
	}
	if (!document.getElementById("acode-terminal-styles")) {
		const $style = document.createElement("style");
		$style.id = "acode-terminal-styles";
		$style.textContent = terminalManager.getTerminalStyles();
		document.body.append($style);
	}
	const { default: TerminalComponent } = await import(
		"components/terminal/terminal"
	);
	removeRetry();
	const $el = document.createElement("div");
	$el.className = "kite-panel-session";
	$body.append($el);
	const component = new TerminalComponent({ serverMode: true });
	component.mount($el);
	const session = { id: nextId++, name: "", component, $el };
	session.name = name || `Terminal ${session.id}`;
	sessions.splice(index ?? sessions.length, 0, session);
	component.onProcessExit = () => close(session);
	show(session);
	try {
		await component.connectToSession();
	} catch (error) {
		close(session, { keepPanel: true });
		toast(`Terminal failed to start: ${error?.message || error}`);
		return null;
	}
	return session;
}

function show(session) {
	for (const item of sessions) item.$el.hidden = item !== session;
	state.component = session.component;
	render();
	requestAnimationFrame(() => {
		session.component.fitAndResizeTerminal?.();
		session.component.focus?.();
	});
}

/**
 * @param {Session} session
 * @param {{keepPanel?: boolean}} [options] keepPanel: a replacement is
 * coming (Restart), or a failed start shows Retry instead
 */
function close(session, { keepPanel = false } = {}) {
	const index = sessions.indexOf(session);
	if (index < 0) return;
	sessions.splice(index, 1);
	session.component.dispose();
	session.$el.remove();
	if (state.component === session.component) {
		state.component = null;
		const next = sessions[Math.min(index, sessions.length - 1)];
		if (next) show(next);
	}
	render();
	if (!sessions.length && !keepPanel) onEmpty();
}

function closeActive() {
	const session = active();
	if (session) close(session);
}

/**
 * Replaces the shown shell with a fresh one in the same tab. The panel stays
 * open, even when it was the only tab, and offers Retry if the new shell
 * fails.
 */
async function restartActive() {
	const session = active();
	const place = session
		? { name: session.name, index: sessions.indexOf(session) }
		: {};
	if (session) close(session, { keepPanel: true });
	const next = await add(place);
	if (!next && !sessions.length) showRetry(place);
	return next;
}

function showRetry(place) {
	removeRetry();
	if (!$body) return;
	const $retry = document.createElement("div");
	$retry.className = "kite-panel-retry";
	const $text = document.createElement("p");
	$text.textContent = "The terminal did not start.";
	const $button = document.createElement("button");
	$button.type = "button";
	$button.textContent = "Retry";
	$button.onclick = async () => {
		$button.disabled = true;
		if (!(await add(place)) && !sessions.length) showRetry(place);
	};
	$retry.append($text, $button);
	$body.append($retry);
}

function removeRetry() {
	$body?.querySelector(".kite-panel-retry")?.remove();
}

function render() {
	if (!$tabs) return;
	$tabs.replaceChildren(
		...sessions.map((session) => {
			const current = session.component === state.component;
			const $tab = document.createElement("button");
			$tab.type = "button";
			$tab.className = `kite-panel-tab${current ? " active" : ""}`;
			$tab.textContent = session.name;
			$tab.title = current ? "Tap to rename" : session.name;
			$tab.onclick = () => (current ? rename(session) : show(session));
			return $tab;
		}),
	);
}

async function rename(session) {
	const { default: prompt } = await import("dialogs/prompt");
	const name = await prompt("Tab name", session.name, "text");
	if (!name?.trim()) return;
	session.name = name.trim().slice(0, 24);
	render();
}
