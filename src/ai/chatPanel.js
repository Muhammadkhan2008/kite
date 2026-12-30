import "./chatPanel.scss";
import Agent from "agent/agent";
import { goTo } from "agent/agentWorkspace";
import { BUILD } from "agent/planMode";
import { currentRules } from "agent/projectRules";
import { applyAnswer, RULES } from "agent/tasks";
import {
	chooseProject,
	otherProjectOfActiveFile,
	projectFolder,
	setProject,
} from "agent/workspace";
import KiteLogo from "components/kiteLogo";
import toast from "components/toast";
import vms from "vm/vms";
import { agentEvents, failureText } from "./agentEvents";
import agentStatus from "./agentStatus";
import chat from "./client";
import cloud from "./cloud";
import cloudNotice from "./cloudNotice";
import createComposer, { openAiSettings } from "./composer";
import aiConfig from "./config";
import withFile, { sendable } from "./fileContext";
import { mentionedFiles } from "./mentions";
import ollama, { isLocal } from "./ollama";
import savedChats from "./savedChats";
import sayMore from "./sayMore";
import Timeline from "./timeline";

export const AI_SIDEBAR_ID = "ai-assistant";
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
	["Write project rules", RULES],
];

/** For Ask: who reads the answer sees where its code goes, and so does the agent. */
const NAME_FILES =
	"When code belongs in a file, write the file's path after the language, as in ```js src/app.js";

/** Kite Cloud answers that stay the same until something is changed. */
const NO_RETRY = new Set([
	"kite_quota",
	"kite_plan",
	"kite_model",
	"kite_blocked",
	"kite_signed_out",
]);

const agent = new Agent();
/** Agent and Ask keep separate conversations. */
const timelines = { agent: new Timeline(), ask: new Timeline() };
timelines.ask.onApply = apply;
let timeline = timelines.agent;
/** @type {import("./client").ChatMessage[]} */
const askHistory = [];
const saved = savedChats({
	agent,
	askHistory,
	timelines,
	isBusy() {
		if (controller) toast("Stop the running task first");
		return !!controller;
	},
	onShow: (id) => setMode(id),
	onEmpty: refreshEmpty,
	onContinue: () => resume(timelines.agent),
	onPlan: offerBuild,
	onQuestion(text, images) {
		if (!ui.input.value) backToInput(text, images);
	},
	onEdit(text, images) {
		backToInput(text, images);
		ui.input.focus();
	},
});
/** Ends when the chats from before the restart are back. */
let restored = Promise.resolve();
let mode = localStorage.getItem("ai.panel.mode") === "ask" ? "ask" : "agent";
/** @type {AbortController|null} */
let controller = null;
/** The conversation of the running request; the other one can be on the screen. */
let runningAt = null;
/** The running request; it settles once its last step has ended. */
let running = Promise.resolve();
let pending = null;
/** What the user was writing when a button elsewhere asked for something. */
let draft = null;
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
 * @param {{send?: boolean, focus?: boolean, mode?: "agent"|"ask", images?: string[]}} [options]
 */
export async function openChat(prompt, options = {}) {
	const { default: sidebarApps } = await import("sidebarApps");
	pending = { prompt, ...options };
	sidebarApps.open(AI_SIDEBAR_ID);
	flushPending();
}

/**
 * Opens the panel in agent mode and starts the task.
 * @param {string} prompt
 * @param {string[]} [images] data URLs
 */
export function openAgent(prompt, images) {
	return openChat(prompt, { mode: "agent", images });
}

function initPanel(container) {
	container.classList.add("ai-chat");
	composer = createComposer({
		onSubmit: (text) => {
			composer.setText(text);
			send();
		},
		onStop: requestStop,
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
	const notice = cloudNotice();
	ui.refreshNotice = notice.refresh;
	container.append(
		<div className="ai-header">
			{ui.modes}
			<span className="spacer"></span>
			<span
				className="icon historyrestore"
				title="Chats"
				onclick={saved.list.toggle}
			></span>
			<span className="icon add" title="New task" onclick={clearChat}></span>
			<span
				className="icon settings"
				title="AI settings"
				onclick={openAiSettings}
			></span>
		</div>,
		notice.$el,
		timelines.agent.$el,
		timelines.ask.$el,
		timelines.agent.$foot,
		timelines.ask.$foot,
		composer.$el,
		saved.list.$el,
	);

	setMode(mode);
	restored = saved.restore();
	// The welcome screen offers Kite Cloud or a key: keep it current.
	const offConfig = aiConfig.onChange(refreshEmpty);
	const offCloud = cloud.onChange(refreshEmpty);
	void notice.refresh();
	return () => {
		offConfig();
		offCloud();
		notice.dispose();
		composer.dispose();
	};
}

function onSelected() {
	agentStatus.seen();
	composer?.refresh();
	void ui.refreshNotice?.();
	refreshEmpty();
	flushPending();
}

function refreshEmpty() {
	if (timeline?.isEmpty && !controller) renderEmpty();
}

function flushPending() {
	if (!pending || !ui.input) return;
	const {
		prompt,
		send: shouldSend = true,
		focus = true,
		mode: requestedMode,
		images = [],
	} = pending;
	pending = null;
	if (requestedMode && requestedMode !== mode) setMode(requestedMode);
	if (!prompt) {
		if (focus) ui.input.focus();
		return;
	}
	if (!shouldSend) {
		backToInput(prompt, images);
		ui.input.focus();
		return;
	}
	draft ??= { text: ui.input.value, images: composer.pictures };
	composer.clear();
	composer.setText(prompt);
	composer.addPictures(images);
	send();
}

/** What was in the box is on its way. */
function emptyBox() {
	composer.clear();
	if (draft) backToInput(draft.text, draft.images);
	draft = null;
}

function setMode(next) {
	mode = next;
	timeline = timelines[mode];
	timelines.agent.hidden = mode !== "agent";
	timelines.ask.hidden = mode !== "ask";
	localStorage.setItem("ai.panel.mode", mode);
	for (const $item of ui.modes.children) {
		$item.classList.toggle("active", $item.dataset.mode === mode);
	}
	composer.setPlaceholder(
		mode === "agent"
			? "Say what to build or fix, or type / for commands"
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
					? `The agent creates and edits files and runs commands ${vms.active() ? `on your VM "${vms.active().name}"` : "in the Alpine terminal"}.`
					: "Answers use your open file or selection as context."}
			</p>
			{!aiConfig.isReady() && <div className="ai-setups">{setupButtons()}</div>}
			{isAgent && (
				<div className="ai-suggestions">
					{SUGGESTIONS.map(([label, prompt]) => (
						<span
							onclick={() => {
								composer.setText(prompt);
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

/** Two ways to start; the one that works right now comes first. */
function setupButtons() {
	const ownKey = (
		<button type="button" className="ai-setup" onclick={openAiSettings}>
			Add your API key
		</button>
	);
	if (!cloud.isAvailable()) return [ownKey];
	const signedOut = !cloud.session();
	const kiteCloud = (
		<button
			type="button"
			className="ai-setup"
			onclick={() => openCloud({ signIn: signedOut })}
		>
			{signedOut ? "Sign in to Kite Cloud" : "Use Kite Cloud"}
		</button>
	);
	return cloud.cachedStatus().ok ? [kiteCloud, ownKey] : [ownKey, kiteCloud];
}

async function send() {
	await restored;
	const text = ui.input.value.trim();
	if (!text) return;
	if (controller) {
		if (runningAt !== timeline || mode !== "agent") {
			toast("Stop the running task first, or wait for its end");
			return;
		}
		sayMore(agent, timeline, text, composer.pictures, backToInput);
		emptyBox();
		return;
	}
	if (!aiConfig.isReady()) {
		if (aiConfig.activeProvider().cloud) {
			toast("Sign in to Kite Cloud first");
			openCloud({ signIn: true });
			return;
		}
		toast("Add your API key first");
		openAiSettings();
		return;
	}
	if (aiConfig.needsModel() && !(await changeModel())) return;
	const tl = timeline;
	const images = composer.pictures;
	if (tl.isEmpty) tl.clear();
	emptyBox();
	await answer(tl, text, images);
}

/** Shows what the user says, and runs the agent or Ask for it. */
async function answer(tl, text, images) {
	const agentMode = tl === timelines.agent;
	tl.$el.querySelector(".ai-offer")?.remove();
	tl.userBubble(text, images);
	if (agentMode && !vms.active()) warnOtherProject(tl);
	await execute(tl, agentMode, (signal) =>
		agentMode
			? runAgent(tl, text, signal, images)
			: runAsk(tl, text, signal, images),
	);
}

/** The agent puts the code of an answer into the project. */
function apply(question, text) {
	if (controller) {
		toast("Stop the running task first, or wait for its end");
		return;
	}
	void openAgent(applyAnswer(question, text));
}

/** Under a plan: one tap lets the agent start. */
function offerBuild() {
	const text = "This is only a plan. Nothing was changed.";
	timelines.agent
		.notice(text, false, { label: "Build it", run: build })
		.classList.add("ai-offer");
}

async function build() {
	if (controller) {
		toast("Stop the running task first, or wait for its end");
		offerBuild();
		return;
	}
	await aiConfig.update({ permissionMode: "edits" });
	await answer(timelines.agent, BUILD, []);
}

/**
 * Runs one request with a Stop button. When an agent task fails or is
 * stopped, its finished steps stay in the conversation and Retry/Resume
 * continues from there instead of starting over.
 */
function execute(tl, agentMode, task) {
	controller = new AbortController();
	running = attempt(tl, agentMode, task);
	return running;
}

async function attempt(tl, agentMode, task) {
	const started = Date.now();
	composer.setBusy(true);
	runningAt = tl;
	if (agentMode) agentStatus.begin(requestStop);
	try {
		await startOfflineModel(tl);
		await task(controller.signal);
		if (agentMode) agentStatus.end("done", tl.lastAnswer);
		if (agentMode && agent.messages.at(-1).isPlan) offerBuild();
	} catch (error) {
		tl.$el.querySelector(".ai-stop-requested")?.remove();
		const notice = failureNotice(tl, error, agentMode);
		tl.notice(...notice);
		// Who stopped it knows that it stopped.
		const isStopped = error?.name === "AbortError";
		if (agentMode) agentStatus.end(isStopped ? "idle" : "failed", notice[0]);
	} finally {
		controller = null;
		runningAt = null;
		for (const { onLeft } of agent.said.splice(0)) onLeft();
		tl.hideThinking();
		tl.settle();
		if (agentMode) tl.took(Date.now() - started);
		composer.setBusy(false);
		void saved.chats[agentMode ? "agent" : "ask"].flush();
	}
}

/** Puts a message back into the box, before what is typed there. */
function backToInput(text, images = []) {
	const typed = ui.input.value.trim();
	composer.setText([text, typed].filter(Boolean).join("\n\n"));
	composer.addPictures(images);
}

/** Text, error flag and buttons for a failed or stopped request. */
function failureNotice(tl, error, agentMode) {
	const aborted = error?.name === "AbortError";
	if (error?.code === "project-mismatch") {
		return [
			error.message,
			true,
			[
				{
					label: "Switch back and continue",
					run: () => {
						goTo(error.project);
						resume(tl);
					},
				},
				{ label: "Start a new task here", run: clearChat },
			],
		];
	}
	if (error?.code === "steps") {
		return [error.message, false, { label: "Continue", run: () => resume(tl) }];
	}
	if (error?.code === "project-missing") {
		return [error.message, true, { label: "Choose project", run: pickProject }];
	}
	const message = !aborted
		? failureText(error)
		: error.unconfirmed
			? `${error.message} Later steps are cancelled.`
			: "Stopped. Nothing else will run.";
	const actions = [];
	// Kite Cloud's daily limit, plan or a block: retrying cannot help.
	const pointless = NO_RETRY.has(error?.code);
	if (agentMode && agent.canResume && !pointless) {
		actions.push({
			label: aborted ? "Resume" : "Retry",
			run: () => resume(tl),
		});
	}
	if (!aborted) actions.push(...errorActions(error, message));
	return [message, !aborted || !!error.unconfirmed, actions];
}

/** Stop: says it was asked for; "Stopped" only shows once it has ended. */
function requestStop() {
	if (!controller || controller.signal.aborted) return;
	runningAt
		.notice("Stop requested… waiting for the running step to end.", false)
		.classList.add("ai-stop-requested");
	controller.abort();
}

async function pickProject() {
	await chooseProject();
	composer.refresh();
}

function resume(tl) {
	if (controller) return;
	tl.notice("Continuing from the last finished step…", false);
	return execute(tl, true, (signal) =>
		agent.resume(agentEvents(tl, signal, agent, saved.chats.agent), signal),
	);
}

/** Points out when the open file belongs to another open project. */
function warnOtherProject(tl) {
	const other = otherProjectOfActiveFile();
	if (!other) return;
	const name = other.title || other.url.split("/").pop();
	tl.notice(
		`The open file is in "${name}", but the agent works in "${projectFolder()?.title || "the selected project"}".`,
		false,
		{
			label: `Use ${name} next time`,
			run: () => {
				setProject(other.url);
				toast(`Project: ${name}`);
			},
		},
	);
}

/** Starts Ollama on this phone when it is the active provider. */
async function startOfflineModel(tl) {
	if (aiConfig.activeProvider().id !== "ollama") return;
	if (!isLocal(aiConfig.activeBaseUrl())) return;
	if (await ollama.isRunning()) return;
	tl.notice("Starting offline AI…", false);
	await ollama.ensureRunning();
}

/** What the user can do about a failure: Kite Cloud says why by code. */
function errorActions(error, message) {
	const account = { label: "Kite Cloud account", run: () => openCloud() };
	const ownKey = { label: "Use my own key", run: openAiSettings };
	switch (error?.code) {
		case "kite_quota":
		case "kite_blocked":
		case "kite_maintenance":
		case "kite_setup":
			return [account, ownKey];
		case "kite_plan":
		case "kite_model":
			return [{ label: "Choose another model", run: changeModel }, account];
		case "kite_signed_out":
			return [{ label: "Sign in", run: () => openCloud({ signIn: true }) }];
	}
	const fix = errorAction(message);
	return fix ? [fix] : [];
}

/** A one-tap fix for errors the user can solve in settings. */
function errorAction(message) {
	if (
		/cannot use tools|no credit|credits|model .*not found|not a valid model|no endpoints|did not answer|temporarily|overloaded|^5\d\d:/i.test(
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
	const isChanged = await pickModel();
	if (isChanged) composer.refresh();
	return isChanged;
}

function runAgent(timeline, text, signal, images) {
	const events = agentEvents(timeline, signal, agent, saved.chats.agent);
	return agent.run(text, events, signal, images);
}

async function runAsk(timeline, text, signal, images) {
	const mentioned = await mentionedFiles(text);
	const question = {
		role: "user",
		content: withFile(text + mentioned.text),
		prompt: text,
		...(mentioned.hasSecret && { secret: true }),
		...(images.length && { images }),
	};
	askHistory.push(question);
	timeline.sent(question);
	saved.chats.ask.save();
	timeline.showThinking(aiConfig.providerName());
	let sofar = "";
	try {
		const reply = await chat({
			messages: sendable(askHistory),
			rules: [NAME_FILES, await currentRules()].filter(Boolean).join("\n\n"),
			signal,
			onToken(_, full) {
				timeline.hideThinking();
				timeline.draft(full);
				sofar = full;
			},
		});
		if (!reply.trim()) {
			askHistory.pop();
			timeline.dropDraft();
			timeline.notice(
				"The model sent an empty answer. Thinking models sometimes use every token before replying. Send again, raise Max tokens, or pick another model.",
				true,
				{ label: "Choose another model", run: changeModel },
			);
			return;
		}
		askHistory.push({ role: "assistant", content: reply });
		timeline.assistantDone(reply);
	} catch (error) {
		if (error?.name === "AbortError" && sofar.trim()) {
			// What was read already stays, and "go on" can build on it.
			askHistory.push({ role: "assistant", content: sofar });
			timeline.assistantDone(sofar);
			throw error;
		}
		askHistory.pop();
		timeline.dropDraft();
		throw error;
	}
}

async function clearChat() {
	const ended = mode;
	// A new question does not end what the agent does, and the other way round.
	if (runningAt === timelines[ended]) {
		requestStop();
		// Its last step still belongs to the old chat.
		await running;
	}
	saved.close(ended);
}

/** @param {{signIn?: boolean}} [options] */
async function openCloud(options) {
	const { default: cloudPage } = await import("pages/cloudPlans");
	cloudPage(options);
}
