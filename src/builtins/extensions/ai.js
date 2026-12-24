import { aiChatCommands, aiEditCommands } from "ai/actions";
import chatPanel from "ai/chatPanel";
import selectionMenu from "lib/selectionMenu";

export const aiAssistant = {
	id: "ai-assistant",
	name: "AI Agent",
	description:
		"Agent that creates and edits files and runs Alpine commands, plus Ask mode. BYOK: OpenAI, Claude, Gemini, OpenRouter, Groq, Mistral, DeepSeek, Ollama.",
	icon: "kite-agent",
	category: "AI",
	activate(ctx) {
		ctx.addSidebarApp(chatPanel);
		ctx.addCommands(aiChatCommands);
	},
};

export const aiCodeActions = {
	id: "ai-code-actions",
	name: "AI Code Actions",
	description:
		"Change code with your own words and see the diff first. Refactor, fix, optimize, document, type, convert and generate code.",
	icon: "wand",
	category: "AI",
	activate(ctx) {
		ctx.addCommands(aiEditCommands);
		ctx.onDispose(
			selectionMenu.add(
				() => acode.execCommand("ai-edit"),
				<span className="icon kite-agent"></span>,
				"selected",
				false,
				{ id: "ai-edit", label: "Edit with AI" },
			),
		);
	},
};
