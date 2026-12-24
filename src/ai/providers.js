/**
 * @typedef {object} AiProvider
 * @property {string} id
 * @property {string} name
 * @property {"openai"|"anthropic"|"gemini"} format wire protocol
 * @property {string} baseUrl
 * @property {string} defaultModel
 * @property {string[]} models suggested models, the user may type any other
 * @property {boolean} needsKey
 * @property {boolean} [needsUrl] its address is only an example
 * @property {string} [keyUrl] where the user creates a key
 * @property {boolean} [editableUrl] base URL can be changed by the user
 * @property {boolean} [cloud] Kite Cloud: no key, the account pays (see ai/cloud)
 */

/** @type {AiProvider[]} */
const providers = [
	{
		id: "kite-cloud",
		name: "Kite Cloud",
		format: "openai",
		baseUrl: "",
		defaultModel: "",
		models: [],
		needsKey: false,
		cloud: true,
	},
	{
		id: "openai",
		name: "OpenAI",
		format: "openai",
		baseUrl: "https://api.openai.com/v1",
		defaultModel: "gpt-4.1-mini",
		models: ["gpt-4.1-mini", "gpt-4.1", "gpt-4o", "gpt-4o-mini", "o4-mini"],
		needsKey: true,
		keyUrl: "https://platform.openai.com/api-keys",
	},
	{
		id: "anthropic",
		name: "Anthropic Claude",
		format: "anthropic",
		baseUrl: "https://api.anthropic.com/v1",
		defaultModel: "claude-sonnet-5-5",
		models: ["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"],
		needsKey: true,
		keyUrl: "https://console.anthropic.com/settings/keys",
	},
	{
		id: "gemini",
		name: "Google Gemini",
		format: "gemini",
		baseUrl: "https://generativelanguage.googleapis.com/v1beta",
		defaultModel: "gemini-2.5-flash",
		models: ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.0-flash"],
		needsKey: true,
		keyUrl: "https://aistudio.google.com/app/apikey",
	},
	{
		id: "openrouter",
		name: "OpenRouter",
		format: "openai",
		baseUrl: "https://openrouter.ai/api/v1",
		defaultModel: "openrouter/auto",
		models: [
			"openrouter/auto",
			"anthropic/claude-sonnet-5.5",
			"openai/gpt-4.1-mini",
			"google/gemini-2.5-flash",
			"deepseek/deepseek-chat",
			"qwen/qwen3-coder",
		],
		needsKey: true,
		keyUrl: "https://openrouter.ai/keys",
	},
	{
		id: "groq",
		name: "Groq",
		format: "openai",
		baseUrl: "https://api.groq.com/openai/v1",
		defaultModel: "llama-3.3-70b-versatile",
		models: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"],
		needsKey: true,
		keyUrl: "https://console.groq.com/keys",
	},
	{
		id: "mistral",
		name: "Mistral",
		format: "openai",
		baseUrl: "https://api.mistral.ai/v1",
		defaultModel: "codestral-latest",
		models: [
			"codestral-latest",
			"mistral-large-latest",
			"mistral-small-latest",
		],
		needsKey: true,
		keyUrl: "https://console.mistral.ai/api-keys",
	},
	{
		id: "deepseek",
		name: "DeepSeek",
		format: "openai",
		baseUrl: "https://api.deepseek.com/v1",
		defaultModel: "deepseek-chat",
		models: ["deepseek-chat", "deepseek-reasoner"],
		needsKey: true,
		keyUrl: "https://platform.deepseek.com/api_keys",
	},
	{
		id: "xai",
		name: "xAI Grok",
		format: "openai",
		baseUrl: "https://api.x.ai/v1",
		defaultModel: "grok-3-mini",
		models: ["grok-3-mini", "grok-3"],
		needsKey: true,
		keyUrl: "https://console.x.ai",
	},
	{
		id: "ollama",
		name: "Ollama (local / LAN)",
		format: "openai",
		baseUrl: "http://127.0.0.1:11434/v1",
		defaultModel: "qwen2.5-coder:1.5b",
		models: ["qwen2.5-coder:1.5b", "llama3.2:3b", "deepseek-coder:1.3b"],
		needsKey: false,
		editableUrl: true,
	},
	{
		id: "custom",
		name: "Custom (OpenAI-compatible)",
		format: "openai",
		baseUrl: "https://your-endpoint.example/v1",
		defaultModel: "model-name",
		models: [],
		needsKey: false,
		needsUrl: true,
		editableUrl: true,
	},
];

export default providers;

/**
 * @param {string} id
 * @returns {AiProvider}
 */
export function getProvider(id) {
	return (
		providers.find((provider) => provider.id === id) ||
		providers.find((provider) => provider.id === "openai")
	);
}
