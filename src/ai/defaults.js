export const DEFAULT_AI_SETTINGS = {
	enabled: true,
	provider: "openai",
	models: {},
	/** Suggestions while typing: off, because every one costs a request. */
	tabComplete: false,
	tabModels: {},
	baseUrls: {},
	temperature: 0.2,
	maxTokens: 4096,
	includeFileContext: true,
	permissionMode: "edits",
	agentInstructions: "",
	projectRules: true,
	/** Kite Cloud server for testing; empty uses the built-in one. */
	cloudUrl: "",
	systemPrompt:
		"You are an expert pair programmer inside a mobile code editor. Be concise. Always return code in fenced Markdown blocks with a language tag.",
};
