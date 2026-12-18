import { aiChatCommands, aiEditCommands } from "ai/actions";
import chatPanel from "ai/chatPanel";

export const aiAssistant = {
	id: "ai-assistant",
	name: "AI Agent",
	description:
		"Agent that creates and edits files and runs Alpine commands, plus Ask mode. BYOK: OpenAI, Claude, Gemini, OpenRouter, Groq, Mistral, DeepSeek, Ollama.",
	icon: "wand-sparkles",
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
		"Refactor, fix, optimize, document, type, convert and generate code at the cursor.",
	icon: "wand",
	category: "AI",
	activate(ctx) {
		ctx.addCommands(aiEditCommands);
	},
};
