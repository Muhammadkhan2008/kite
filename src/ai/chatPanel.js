import "./chatPanel.scss";
import {
	activeLanguage,
	activeView,
	copyText,
	insertAtCursor,
	selectedText,
} from "builtins/editorUtils";
import toast from "components/toast";
import DOMPurify from "dompurify";
import chat from "./client";
import aiConfig from "./config";
import renderMarkdown from "./markdown";

export const AI_SIDEBAR_ID = "ai-assistant";
const MAX_CONTEXT_CHARS = 12000;

/** @type {import("./client").ChatMessage[]} */
const history = [];
/** @type {AbortController|null} */
let controller = null;
/** @type {HTMLElement|null} */
let $messages = null;
/** @type {HTMLTextAreaElement|null} */
let $input = null;
/** @type {HTMLElement|null} */
let $status = null;
/** @type {HTMLButtonElement|null} */
let $send = null;
let pendingPrompt = null;

export default [
	"wand-sparkles",
	AI_SIDEBAR_ID,
	"AI Assistant",
	initPanel,
	false,
	onSelected,
];

/**
 * Opens the panel and optionally sends a prompt right away.
 * @param {string} [prompt]
 * @param {{send?: boolean}} [options]
 */
export async function openChat(prompt, options = {}) {
	const { default: sidebarApps } = await import("sidebarApps");
	if (prompt) pendingPrompt = { prompt, send: options.send !== false };
	sidebarApps.open(AI_SIDEBAR_ID);
	flushPending();
}

function initPanel(container) {
	container.classList.add("ai-chat");
	$messages = <div className="ai-messages scroll"></div>;
	$input = (
		<textarea
			className="ai-input"
			rows="2"
			placeholder="Ask AI about your code…"
			onkeydown={(event) => {
				if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
					event.preventDefault();
					send();
				}
			}}
		></textarea>
	);
	$send = (
		<button type="button" className="ai-send" onclick={toggleSend}>
			<span className="icon send"></span>
		</button>
	);
	$status = <span className="ai-status"></span>;

	container.append(
		<div className="ai-header">
			<span className="ai-title">AI Assistant</span>
			{$status}
			<span
				className="icon delete_outline"
				title="New chat"
				onclick={clearChat}
			></span>
			<span
				className="icon settings"
				title="AI settings"
				onclick={openAiSettings}
			></span>
		</div>,
		$messages,
		<div className="ai-chips">
			{chip("Explain", "Explain this code step by step.")}
			{chip("Find bugs", "Find bugs and risky code here and show fixes.")}
			{chip("Optimize", "Suggest performance and readability improvements.")}
			{chip("Write tests", "Write unit tests for this code.")}
		</div>,
		<div className="ai-composer">
			{$input}
			{$send}
		</div>,
	);

	updateStatus();
	const unsubscribe = aiConfig.onChange(updateStatus);
	renderWelcome();
	return () => unsubscribe();
}

function onSelected() {
	updateStatus();
	flushPending();
}

function flushPending() {
	if (!pendingPrompt || !$input) return;
	const { prompt, send: shouldSend } = pendingPrompt;
	pendingPrompt = null;
	$input.value = prompt;
	if (shouldSend) send();
	else $input.focus();
}

function chip(label, prompt) {
	return (
		<span
			className="ai-chip"
			onclick={() => {
				$input.value = prompt;
				send();
			}}
		>
			{label}
		</span>
	);
}

function renderWelcome() {
	$messages.append(
		<div className="ai-empty">
			<span className="icon wand-sparkles"></span>
			<p>
				Bring your own key — chat, explain, refactor and generate code. Your
				open file or selection is sent as context.
			</p>
			{!aiConfig.isReady() && (
				<button type="button" className="ai-setup" onclick={openAiSettings}>
					Add API key
				</button>
			)}
		</div>,
	);
}

function updateStatus() {
	if (!$status) return;
	const provider = aiConfig.activeProvider();
	$status.textContent = aiConfig.isReady()
		? `${provider.name} · ${aiConfig.activeModel()}`
		: "No API key";
	$status.classList.toggle("warn", !aiConfig.isReady());
}

function toggleSend() {
	if (controller) {
		controller.abort();
		return;
	}
	send();
}

async function send() {
	const text = $input.value.trim();
	if (!text || controller) return;
	if (!aiConfig.isReady()) {
		toast("Add your API key first");
		openAiSettings();
		return;
	}

	$messages.querySelector(".ai-empty")?.remove();
	$input.value = "";
	const userContent = withContext(text);
	history.push({ role: "user", content: userContent });
	appendMessage("user", text);

	const $reply = appendMessage("assistant", "");
	$reply.classList.add("loading");
	controller = new AbortController();
	$send.firstChild.className = "icon cancel";

	try {
		const reply = await chat({
			messages: history,
			signal: controller.signal,
			onToken: (_, full) => renderInto($reply, full),
		});
		history.push({ role: "assistant", content: reply });
		renderInto($reply, reply || "_(empty reply)_");
	} catch (error) {
		history.pop();
		const aborted = error?.name === "AbortError";
		$reply.classList.add("error");
		$reply.textContent = aborted ? "Stopped." : error.message || String(error);
	} finally {
		$reply.classList.remove("loading");
		controller = null;
		$send.firstChild.className = "icon send";
	}
}

function withContext(text) {
	if (!aiConfig.value.includeFileContext) return text;
	const file = editorManager.activeFile;
	if (!file || file.type !== "editor") return text;
	const view = editorManager.editor;
	const selection = selectedText(view);
	const { filename } = activeLanguage();
	const code = selection || view.state.doc.toString();
	if (!code.trim()) return text;
	const label = selection ? "Selected code" : "Current file";
	return `${text}\n\n${label} (${filename}):\n\`\`\`\n${code.slice(0, MAX_CONTEXT_CHARS)}\n\`\`\``;
}

function appendMessage(role, text) {
	const $message = <div className={`ai-message ${role}`}></div>;
	if (text) renderInto($message, text, role === "user");
	$messages.append($message);
	$messages.scrollTop = $messages.scrollHeight;
	return $message;
}

function renderInto($el, text, plain = false) {
	$el.textContent = "";
	if (plain) {
		$el.textContent = text;
		return;
	}
	for (const part of renderMarkdown(text)) {
		if (part.type === "html") {
			$el.append(
				<div
					className="ai-text"
					innerHTML={DOMPurify.sanitize(part.html)}
				></div>,
			);
			continue;
		}
		$el.append(codeBlock(part));
	}
	$messages.scrollTop = $messages.scrollHeight;
}

function codeBlock({ lang, code }) {
	return (
		<div className="ai-code">
			<div className="ai-code-bar">
				<span>{lang || "code"}</span>
				<span className="icon copy" onclick={() => copyText(code)}></span>
				<span
					className="icon add"
					title="Insert at cursor"
					onclick={() => {
						const view = activeView();
						if (view) insertAtCursor(view, code);
					}}
				></span>
			</div>
			<pre>{code}</pre>
		</div>
	);
}

function clearChat() {
	controller?.abort();
	history.length = 0;
	$messages.textContent = "";
	renderWelcome();
}

async function openAiSettings() {
	const { default: aiSettings } = await import("settings/aiSettings");
	aiSettings();
}
