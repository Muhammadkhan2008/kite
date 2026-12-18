import "./chatPanel.scss";
import Agent from "agent/agent";
import { getWorkspace } from "agent/workspace";
import { activeLanguage, selectedText } from "builtins/editorUtils";
import toast from "components/toast";
import chat from "./client";
import aiConfig from "./config";
import Timeline from "./timeline";

export const AI_SIDEBAR_ID = "ai-assistant";
const MAX_CONTEXT_CHARS = 12000;
const MODES = { agent: "Agent", ask: "Ask" };
const PERMISSIONS = {
	ask: "Ask every time",
	edits: "Auto-edit files",
	auto: "Full auto",
};
const SUGGESTIONS = [
	[
		"Todo app",
		"Create a responsive todo app with HTML, CSS and JavaScript in a folder named todo. Save todos in localStorage.",
	],
	[
		"Node API",
		"Set up a Node.js Express REST API in a folder named api with a /health route. Install dependencies and start it.",
	],
	[
		"Explain project",
		"Explore this workspace and explain how the project is structured.",
	],
	[
		"Fix current file",
		"Check the file open in the editor for bugs and fix them.",
	],
];

const agent = new Agent();
const timeline = new Timeline();
/** @type {import("./client").ChatMessage[]} */
const askHistory = [];
let mode = localStorage.getItem("ai.panel.mode") === "ask" ? "ask" : "agent";
/** @type {AbortController|null} */
let controller = null;
let pending = null;
/** @type {Record<string, HTMLElement>} */
const ui = {};

export default [
	"wand-sparkles",
	AI_SIDEBAR_ID,
	"AI Agent",
	initPanel,
	false,
	onSelected,
];

/**
 * Opens the panel and optionally sends a prompt.
 * @param {string} [prompt]
 * @param {{send?: boolean, mode?: "agent"|"ask"}} [options]
 */
export async function openChat(prompt, options = {}) {
	const { default: sidebarApps } = await import("sidebarApps");
	pending = { prompt, send: options.send !== false, mode: options.mode };
	sidebarApps.open(AI_SIDEBAR_ID);
	flushPending();
}

/** Opens the panel in agent mode and starts the task. */
export function openAgent(prompt) {
	return openChat(prompt, { mode: "agent" });
}

function initPanel(container) {
	container.classList.add("ai-chat");
	ui.input = (
		<textarea
			className="ai-input"
			rows="1"
			oninput={autoGrow}
			onkeydown={(event) => {
				if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
					event.preventDefault();
					send();
				}
			}}
		></textarea>
	);
	ui.send = (
		<button type="button" className="ai-send" onclick={toggleSend}>
			<span className="icon send"></span>
		</button>
	);
	ui.status = <span className="ai-model" onclick={openAiSettings}></span>;
	ui.modes = (
		<div className="ai-segment">
			{Object.entries(MODES).map(([id, label]) => (
				<span data-mode={id} onclick={() => setMode(id)}>
					{label}
				</span>
			))}
		</div>
	);
	ui.permission = <span className="ai-pill" onclick={cyclePermission}></span>;
	ui.workspace = <span className="ai-pill muted"></span>;

	container.append(
		<div className="ai-header">
			{ui.modes}
			<span className="spacer"></span>
			<span className="icon add" title="New task" onclick={clearChat}></span>
			<span
				className="icon settings"
				title="AI settings"
				onclick={openAiSettings}
			></span>
		</div>,
		timeline.$el,
		<div className="ai-composer">
			<div className="ai-context">
				{ui.workspace}
				{ui.permission}
			</div>
			<div className="ai-box">
				{ui.input}
				{ui.send}
			</div>
			{ui.status}
		</div>,
	);

	setMode(mode);
	const unsubscribe = aiConfig.onChange(updateStatus);
	return () => unsubscribe();
}

function onSelected() {
	updateStatus();
	flushPending();
}

function flushPending() {
	if (!pending || !ui.input) return;
	const { prompt, send: shouldSend, mode: requestedMode } = pending;
	pending = null;
	if (requestedMode && requestedMode !== mode) setMode(requestedMode);
	if (!prompt) {
		ui.input.focus();
		return;
	}
	ui.input.value = prompt;
	if (shouldSend) send();
	else ui.input.focus();
}

function setMode(next) {
	mode = next;
	localStorage.setItem("ai.panel.mode", mode);
	for (const $item of ui.modes.children) {
		$item.classList.toggle("active", $item.dataset.mode === mode);
	}
	ui.input.placeholder =
		mode === "agent"
			? "Tell the agent what to build or fix…"
			: "Ask about your code…";
	ui.permission.hidden = mode !== "agent";
	if (timeline.isEmpty) renderEmpty();
	updateStatus();
}

async function updateStatus() {
	if (!ui.status) return;
	const provider = aiConfig.activeProvider();
	const ready = aiConfig.isReady();
	ui.status.textContent = ready
		? `${provider.name} · ${aiConfig.activeModel()}`
		: "No API key — tap to add";
	ui.status.classList.toggle("warn", !ready);
	ui.permission.textContent = `⚡ ${PERMISSIONS[aiConfig.value.permissionMode] || PERMISSIONS.edits}`;
	try {
		ui.workspace.textContent = `📁 ${(await getWorkspace()).name}`;
	} catch (error) {
		console.error(error);
		ui.workspace.textContent = "";
	}
}

async function cyclePermission() {
	const order = Object.keys(PERMISSIONS);
	const current = aiConfig.value.permissionMode || "edits";
	const next = order[(order.indexOf(current) + 1) % order.length];
	await aiConfig.update({ permissionMode: next });
	toast(PERMISSIONS[next]);
}

function renderEmpty() {
	timeline.clear();
	const isAgent = mode === "agent";
	timeline.custom(
		<div className="ai-empty">
			<div className="ai-orb">
				<span
					className={`icon ${isAgent ? "wand-sparkles" : "chat_bubble"}`}
				></span>
			</div>
			<h3>{isAgent ? "What should we build?" : "Ask anything"}</h3>
			<p>
				{isAgent
					? "The agent creates and edits files and runs commands in the Alpine terminal."
					: "Answers use your open file or selection as context."}
			</p>
			{!aiConfig.isReady() && (
				<button type="button" className="ai-setup" onclick={openAiSettings}>
					Add your API key
				</button>
			)}
			{isAgent && (
				<div className="ai-suggestions">
					{SUGGESTIONS.map(([label, prompt]) => (
						<span
							onclick={() => {
								ui.input.value = prompt;
								send();
							}}
						>
							{label}
						</span>
					))}
				</div>
			)}
		</div>,
	);
}

function toggleSend() {
	if (controller) {
		controller.abort();
		return;
	}
	send();
}

async function send() {
	const text = ui.input.value.trim();
	if (!text || controller) return;
	if (!aiConfig.isReady()) {
		toast("Add your API key first");
		openAiSettings();
		return;
	}
	if (timeline.isEmpty) timeline.clear();
	ui.input.value = "";
	autoGrow.call(ui.input);
	timeline.userBubble(text);
	controller = new AbortController();
	ui.send.firstChild.className = "icon cancel";
	ui.send.classList.add("busy");

	try {
		if (mode === "agent") await runAgent(text, controller.signal);
		else await runAsk(text, controller.signal);
	} catch (error) {
		const aborted = error?.name === "AbortError";
		timeline.notice(
			aborted ? "Stopped." : error.message || String(error),
			!aborted,
		);
	} finally {
		controller = null;
		timeline.hideThinking();
		ui.send.firstChild.className = "icon send";
		ui.send.classList.remove("busy");
	}
}

async function runAgent(text, signal) {
	const cards = new Map();
	await agent.run(
		text,
		{
			onStep: () => timeline.showThinking(),
			onText(reply) {
				timeline.hideThinking();
				timeline.assistant(reply);
			},
			onToolStart(call, tool) {
				timeline.hideThinking();
				cards.set(call.id, timeline.toolCard(call, tool));
			},
			onToolEnd(call, result) {
				const $card = cards.get(call.id) || timeline.toolCard(call, null);
				timeline.finishToolCard($card, result);
			},
			onApproval(call, tool) {
				timeline.hideThinking();
				return timeline.approval(call, tool, signal);
			},
		},
		signal,
	);
}

async function runAsk(text, signal) {
	askHistory.push({ role: "user", content: withContext(text) });
	const $reply = timeline.assistant();
	$reply.classList.add("loading");
	try {
		const reply = await chat({
			messages: askHistory,
			signal,
			onToken: (_, full) => timeline.render($reply, full),
		});
		askHistory.push({ role: "assistant", content: reply });
		timeline.render($reply, reply || "_(empty reply)_");
	} catch (error) {
		askHistory.pop();
		$reply.remove();
		throw error;
	} finally {
		$reply.classList.remove("loading");
	}
}

function withContext(text) {
	if (!aiConfig.value.includeFileContext) return text;
	const file = editorManager.activeFile;
	if (!file || file.type !== "editor") return text;
	const view = editorManager.editor;
	const selection = selectedText(view);
	const code = selection || view.state.doc.toString();
	if (!code.trim()) return text;
	const label = selection ? "Selected code" : "Current file";
	return `${text}\n\n${label} (${activeLanguage().filename}):\n\`\`\`\n${code.slice(0, MAX_CONTEXT_CHARS)}\n\`\`\``;
}

function clearChat() {
	controller?.abort();
	agent.reset();
	askHistory.length = 0;
	renderEmpty();
}

function autoGrow() {
	this.style.height = "auto";
	this.style.height = `${Math.min(this.scrollHeight, 160)}px`;
}

async function openAiSettings() {
	const { default: aiSettings } = await import("settings/aiSettings");
	aiSettings();
}
