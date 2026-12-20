import "./chatPanel.scss";
import Agent from "agent/agent";
import { activeLanguage, selectedText } from "builtins/editorUtils";
import KiteLogo from "components/kiteLogo";
import toast from "components/toast";
import chat from "./client";
import createComposer, { openAiSettings } from "./composer";
import aiConfig from "./config";
import ollama, { isLocal } from "./ollama";
import Timeline from "./timeline";

export const AI_SIDEBAR_ID = "ai-assistant";
const MAX_CONTEXT_CHARS = 12000;
const MODES = { agent: "Agent", ask: "Ask" };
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
/** Agent and Ask keep separate conversations. */
const timelines = { agent: new Timeline(), ask: new Timeline() };
let timeline = timelines.agent;
/** @type {import("./client").ChatMessage[]} */
const askHistory = [];
let mode = localStorage.getItem("ai.panel.mode") === "ask" ? "ask" : "agent";
/** @type {AbortController|null} */
let controller = null;
let pending = null;
/** @type {ReturnType<typeof createComposer>} */
let composer;
/** @type {Record<string, HTMLElement>} */
const ui = {};

export default [
	"kite-agent",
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
	composer = createComposer({
		onSubmit: send,
		onStop: () => controller?.abort(),
	});
	ui.input = composer.$input;
	ui.modes = (
		<div className="ai-segment">
			{Object.entries(MODES).map(([id, label]) => (
				<span data-mode={id} onclick={() => setMode(id)}>
					{label}
				</span>
			))}
		</div>
	);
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
		timelines.agent.$el,
		timelines.ask.$el,
		composer.$el,
	);

	setMode(mode);
	return () => composer.dispose();
}

function onSelected() {
	composer?.refresh();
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
	timeline = timelines[mode];
	timelines.agent.$el.hidden = mode !== "agent";
	timelines.ask.$el.hidden = mode !== "ask";
	localStorage.setItem("ai.panel.mode", mode);
	for (const $item of ui.modes.children) {
		$item.classList.toggle("active", $item.dataset.mode === mode);
	}
	composer.setPlaceholder(
		mode === "agent"
			? "Tell the agent what to build or fix…"
			: "Ask about your code…",
	);
	composer.showPermission(mode === "agent");
	if (timeline.isEmpty) renderEmpty();
}

function renderEmpty() {
	timeline.clear();
	const isAgent = mode === "agent";
	timeline.custom(
		<div className="ai-empty">
			{KiteLogo({ size: 40 })}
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
							<span className="label">{label}</span>
							<span className="icon arrow_forward"></span>
						</span>
					))}
				</div>
			)}
		</div>,
	);
}

async function send() {
	const text = ui.input.value.trim();
	if (!text || controller) return;
	if (!aiConfig.isReady()) {
		toast("Add your API key first");
		openAiSettings();
		return;
	}
	const tl = timeline;
	if (tl.isEmpty) tl.clear();
	composer.clear();
	tl.userBubble(text);
	controller = new AbortController();
	composer.setBusy(true);

	try {
		await startOfflineModel(tl);
		if (mode === "agent") await runAgent(tl, text, controller.signal);
		else await runAsk(tl, text, controller.signal);
	} catch (error) {
		const aborted = error?.name === "AbortError";
		const message = aborted ? "Stopped." : error.message || String(error);
		tl.notice(message, !aborted, aborted ? null : errorAction(message));
	} finally {
		controller = null;
		tl.hideThinking();
		composer.setBusy(false);
	}
}

/** Starts Ollama on this phone when it is the active provider. */
async function startOfflineModel(tl) {
	if (aiConfig.activeProvider().id !== "ollama") return;
	if (!isLocal(aiConfig.activeBaseUrl())) return;
	if (await ollama.isRunning()) return;
	tl.notice("Starting offline AI…", false);
	await ollama.ensureRunning();
}

/** A one-tap fix for errors the user can solve in settings. */
function errorAction(message) {
	if (
		/cannot use tools|no credit|credits|model .*not found|not a valid model|no endpoints/i.test(
			message,
		)
	) {
		return { label: "Choose another model", run: changeModel };
	}
	if (/ollama|11434|failed to fetch/i.test(message) && isOllama()) {
		return {
			label: "Open Offline AI",
			run: () => acode.exec("open", "offline-ai"),
		};
	}
	if (/api key|rejected|unauthori[sz]ed|401|403/i.test(message)) {
		return { label: "Open AI settings", run: openAiSettings };
	}
	return null;
}

function isOllama() {
	return aiConfig.activeProvider().id === "ollama";
}

async function changeModel() {
	const { pickModel } = await import("settings/aiSettings");
	if (await pickModel()) composer.refresh();
}

async function runAgent(timeline, text, signal) {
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

async function runAsk(timeline, text, signal) {
	askHistory.push({ role: "user", content: withContext(text) });
	const $reply = timeline.assistant();
	$reply.classList.add("loading");
	try {
		const reply = await chat({
			messages: askHistory,
			signal,
			onToken: (_, full) => timeline.render($reply, full),
		});
		if (!reply.trim()) {
			askHistory.pop();
			$reply.remove();
			timeline.notice(
				"The model sent an empty answer. Thinking models sometimes use every token before replying. Send again, raise Max tokens, or pick another model.",
				true,
				{ label: "Choose another model", run: changeModel },
			);
			return;
		}
		askHistory.push({ role: "assistant", content: reply });
		timeline.render($reply, reply);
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
	if (mode === "agent") agent.reset();
	else askHistory.length = 0;
	renderEmpty();
}
