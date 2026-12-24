import installTab from "components/terminal/installTab";
import { loadTerminalManager } from "components/terminal/loader";
import toast from "components/toast";
import shellNames from "lib/shellNames";
import state from "./state";
import showStopNotice from "./stopNotice";
import tabStrip from "./tabStrip";

const MAX_SESSIONS = 8;

/**
 * @typedef {object} Session
 * @property {number} id
 * @property {string} name
 * @property {import("components/terminal/terminal").default} component
 * @property {HTMLElement} $el
 * @property {boolean} [stopping]
 */

/** @type {Session[]} */
const sessions = [];
let nextId = 1;
/** Tabs being set up right now: they count toward the limit. */
let starting = 0;
let onEmpty = () => {};
/** @type {HTMLElement|null} */
let $body = null;

/**
 * The panel's terminal tabs. Each tab is its own Alpine shell; switching
 * keeps every shell running. Panel tabs are named "Shell N" so they never
 * share a name with the editor's "Terminal N" tabs.
 */
export default {
	attach,
	add,
	active,
	closeActive,
	restartActive,
	reveal: () => tabStrip.reveal(),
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
	$body = body;
	onEmpty = whenEmpty;
	tabStrip.attach(tabs, { show, rename });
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
	installTab.leave();
	removeRetry();
	const $el = document.createElement("div");
	$el.className = "kite-panel-session";
	$body.append($el);
	const component = new TerminalComponent({ serverMode: true });
	component.mount($el);
	const session = { id: nextId++, name: "", component, $el };
	session.name = name || `Shell ${session.id}`;
	component.label = session.name;
	sessions.splice(index ?? sessions.length, 0, session);
	component.onProcessExit = () => remove(session);
	show(session);
	try {
		await component.connectToSession();
	} catch (error) {
		if (error?.cancelled || !sessions.includes(session)) {
			// The tab was closed while its shell was starting.
			if (error?.stop && !error.stop.stopped) {
				toast(`Stop unconfirmed for PID ${error.pid}: ${error.stop.error}`);
			}
			return null;
		}
		remove(session, { keepPanel: true });
		toast(`Terminal failed to start: ${error?.message || error}`);
		return null;
	}
	if (!sessions.includes(session)) return null;
	shellNames.set(component.pid, session.name);
	await enterProject(component);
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
 * Takes a tab away once its shell is stopped.
 * @param {Session} session
 * @param {{keepPanel?: boolean, showNext?: boolean}} [options] keepPanel: a
 * replacement is coming (Restart), or a failed start shows Retry instead
 */
function remove(session, { keepPanel = false, showNext = true } = {}) {
	const index = sessions.indexOf(session);
	if (index < 0) return;
	sessions.splice(index, 1);
	shellNames.remove(session.component.pid);
	void session.component.dispose();
	session.$el.remove();
	if (state.component === session.component) {
		state.component = null;
		const next = sessions[Math.min(index, sessions.length - 1)];
		if (next && showNext) show(next);
	}
	render();
	if (!sessions.length && !keepPanel) onEmpty();
}

/**
 * Stops the shell first. Its tab stays, with Check status and Retry, until
 * the stop is confirmed, then `next` runs.
 * @param {Session} session
 * @param {() => unknown} next
 */
async function stopThen(session, next) {
	if (session.stopping) return null;
	session.stopping = true;
	render();
	let result;
	try {
		result = await session.component.terminate();
	} finally {
		session.stopping = false;
		render();
	}
	if (!sessions.includes(session)) return null;
	if (result.stopped) return next();
	showStopNotice(session.$el, session, result.error, next);
	return null;
}

function closeActive() {
	const session = active();
	if (session) return stopThen(session, () => remove(session));
}

/**
 * Replaces the shown shell with a fresh one in the same tab: same name, same
 * position. The old shell must be confirmed stopped first. The panel stays
 * open and offers Retry if the new shell fails.
 */
async function restartActive() {
	const session = active();
	if (!session) return add();
	const place = { name: session.name, index: sessions.indexOf(session) };
	return stopThen(session, async () => {
		starting++;
		try {
			remove(session, { keepPanel: true, showNext: false });
			const next = await open(place);
			if (!next && !sessions.length) showRetry(place);
			return next;
		} finally {
			starting--;
		}
	});
}

/** New shells start in the open project's folder, when Alpine can reach it. */
async function enterProject(component) {
	try {
		const { projectFolder, toTerminalPath } = await import("agent/workspace");
		const path = toTerminalPath(projectFolder()?.url);
		if (!path) return;
		component.write(`cd -- '${path.replace(/'/g, "'\\''")}'\r`);
	} catch (error) {
		console.warn("Could not open the project folder in the terminal:", error);
	}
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
	tabStrip.render(sessions, state.component);
}

async function rename(session) {
	const { default: prompt } = await import("dialogs/prompt");
	const name = await prompt("Tab name", session.name, "text");
	if (!name?.trim()) return;
	session.name = name.trim().slice(0, 24);
	session.component.label = session.name;
	shellNames.set(session.component.pid, session.name);
	render();
}
