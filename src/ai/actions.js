import { activeView } from "builtins/editorUtils";
import { suggestHere } from "cm/aiTab";
import inlineEdit from "components/inlineEdit";
import prompt from "dialogs/prompt";
import { openAgent, openChat } from "./chatPanel";
import { IDEAS } from "./editIdeas";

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
	{
		name: "ai-edit",
		description: "AI: Edit code with your own words",
		bindKey: { win: "Alt-K", mac: "Alt-K" },
		requiresView: true,
		exec: () => inlineEdit(),
	},
	...Object.entries(IDEAS).map(([id, { instruction }]) => ({
		name: `ai-${id}`,
		description: `AI: ${capitalize(id)} selection`,
		requiresView: false,
		exec: () => inlineEdit({ instruction }),
	})),
	{
		name: "ai-generate",
		description: "AI: Generate code at cursor",
		requiresView: false,
		exec: () => inlineEdit({ atCursor: true }),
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

function capitalize(text) {
	return text.charAt(0).toUpperCase() + text.slice(1);
}
