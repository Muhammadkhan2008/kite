import {
	activeLanguage,
	activeView,
	copyText,
	insertAtCursor,
	replaceRange,
	selectionOrDocument,
} from "builtins/editorUtils";
import { suggestHere } from "cm/aiTab";
import toast from "components/toast";
import loader from "dialogs/loader";
import prompt from "dialogs/prompt";
import select from "dialogs/select";
import { openAgent, openChat } from "./chatPanel";
import { ask } from "./client";
import aiConfig from "./config";
import { firstCodeBlock } from "./markdown";

const EDIT_ACTIONS = {
	refactor:
		"Refactor this code for readability and maintainability without changing behaviour.",
	document:
		"Add clear documentation comments to this code. Keep the code itself unchanged.",
	fix: "Find and fix bugs in this code.",
	optimize: "Optimize this code for performance.",
	types: "Add type annotations (JSDoc for JavaScript) to this code.",
};

const CHAT_ACTIONS = {
	explain: "Explain this code step by step.",
	review:
		"Review this code like a senior engineer: bugs, security issues, edge cases and style.",
	tests: "Write thorough unit tests for this code.",
};

/** Command descriptors registered by the AI built-in extensions. */
export const aiChatCommands = [
	{
		name: "ai-chat",
		description: "AI: Open agent panel",
		requiresView: false,
		exec: () => openChat(),
	},
	{
		name: "ai-agent-task",
		description: "AI: Give the agent a task",
		requiresView: false,
		async exec() {
			const task = await prompt("What should the agent do?", "", "textarea");
			if (task) openAgent(task);
		},
	},
	...Object.entries(CHAT_ACTIONS).map(([id, instruction]) => ({
		name: `ai-${id}`,
		description: `AI: ${capitalize(id)} code`,
		requiresView: false,
		exec: () => openChat(instruction, { mode: "ask" }),
	})),
];

export const aiEditCommands = [
	{
		name: "ai-suggest",
		description: "AI: Suggest code at cursor",
		bindKey: { win: "Alt-\\", mac: "Alt-\\" },
		requiresView: true,
		exec: (view) => suggestHere(view || activeView()),
	},
	...Object.entries(EDIT_ACTIONS).map(([id, instruction]) => ({
		name: `ai-${id}`,
		description: `AI: ${capitalize(id)} selection`,
		requiresView: false,
		exec: () => editWithAi(instruction),
	})),
	{
		name: "ai-generate",
		description: "AI: Generate code at cursor",
		requiresView: false,
		exec: generateAtCursor,
	},
	{
		name: "ai-convert",
		description: "AI: Convert code to another language",
		requiresView: false,
		exec: convertLanguage,
	},
	{
		name: "ai-commit-message",
		description: "AI: Write commit message for selection/diff",
		requiresView: false,
		exec: () =>
			openChat(
				"Write a concise conventional commit message for this change or diff.",
				{ mode: "ask" },
			),
	},
];

async function editWithAi(instruction) {
	const view = activeView();
	if (!view) return;
	const { from, to, text, isSelection } = selectionOrDocument(view);
	if (!text.trim()) return toast("Nothing to send");
	const { filename } = activeLanguage();
	const reply = await runWithLoader(
		`${instruction}\nReturn ONLY the complete updated code in one fenced block.\n\nFile: ${filename}\n\`\`\`\n${text}\n\`\`\``,
	);
	if (!reply) return;
	const code = firstCodeBlock(reply);
	await offerResult(view, code, { from, to, isSelection });
}

async function generateAtCursor() {
	const view = activeView();
	if (!view) return;
	const request = await prompt("Describe the code to generate", "", "textarea");
	if (!request) return;
	const { filename } = activeLanguage();
	const before = view.state.sliceDoc(
		Math.max(0, view.state.selection.main.from - 3000),
		view.state.selection.main.from,
	);
	const reply = await runWithLoader(
		`Write code for: ${request}\nIt will be inserted at the cursor in ${filename}. Code before the cursor:\n\`\`\`\n${before}\n\`\`\`\nReturn ONLY the new code in one fenced block.`,
	);
	if (reply) insertAtCursor(view, firstCodeBlock(reply));
}

async function convertLanguage() {
	const target = await prompt(
		"Convert to which language?",
		"TypeScript",
		"text",
	);
	if (!target) return;
	openChat(`Convert this code to ${target}. Keep behaviour identical.`, {
		mode: "ask",
	});
}

async function offerResult(view, code, { from, to, isSelection }) {
	const choice = await select("AI result", [
		["replace", isSelection ? "Replace selection" : "Replace file", "check"],
		["insert", "Insert below", "add"],
		["copy", "Copy", "copy"],
		["chat", "Open in chat", "chat_bubble"],
	]);
	if (choice === "replace") replaceRange(view, from, to, code);
	if (choice === "insert") replaceRange(view, to, to, `\n${code}\n`);
	if (choice === "copy") copyText(code);
	if (choice === "chat")
		openChat(`\`\`\`\n${code}\n\`\`\``, {
			send: false,
			mode: "ask",
		});
}

async function runWithLoader(message) {
	if (!aiConfig.isReady()) {
		toast("Add your AI API key in Settings › AI Assistant");
		const { default: aiSettings } = await import("settings/aiSettings");
		aiSettings();
		return null;
	}
	const controller = new AbortController();
	const provider = aiConfig.activeProvider();
	loader.create("AI", `Asking ${provider.name}…`, {
		timeout: 1500,
		oncancel: () => controller.abort(),
	});
	try {
		return await ask(message, controller.signal);
	} catch (error) {
		if (error?.name !== "AbortError") toast(error.message || String(error));
		return null;
	} finally {
		loader.destroy();
	}
}

function capitalize(text) {
	return text.charAt(0).toUpperCase() + text.slice(1);
}
