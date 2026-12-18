export const DEFAULT_AI_SETTINGS = {
	enabled: true,
	provider: "openai",
	models: {},
	baseUrls: {},
	temperature: 0.2,
	maxTokens: 4096,
	includeFileContext: true,
	permissionMode: "edits",
	agentInstructions: "",
	systemPrompt:
		"You are an expert pair programmer inside a mobile code editor. Be concise. Always return code in fenced Markdown blocks with a language tag.",
};
