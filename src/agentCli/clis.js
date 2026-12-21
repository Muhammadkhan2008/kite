/**
 * Coding-agent CLIs Kite can install in Alpine. Each one can run from a
 * sidebar chat (one non-interactive command per message) or full screen in
 * the terminal panel. The user's own key is passed in the environment.
 *
 * @typedef {object} AgentCli
 * @property {string} id
 * @property {string} name
 * @property {string} vendor
 * @property {string} description
 * @property {string} npm package installed with `npm install -g`
 * @property {string} bin
 * @property {string[]} providers AI provider ids whose keys it can use, best first
 * @property {string} [token] Dev Tools token kind it needs instead of a provider key
 * @property {string} homepage
 * @property {(prompt: string, resume: boolean) => string} command
 * @property {string} interactive command that opens its full-screen UI
 * @property {string} policy what the sidebar chat lets the CLI do on its own
 * @property {(provider: string, key: string, model: string) => Record<string, string>} [env]
 * @property {string} [login] runs before each message, e.g. to store the key
 */

const OPENROUTER = "https://openrouter.ai/api/v1";

/** @type {AgentCli[]} */
export default [
	{
		id: "codex",
		name: "Codex CLI",
		vendor: "OpenAI",
		description:
			"OpenAI's coding agent. Reads your project, edits files and runs commands.",
		npm: "@openai/codex",
		bin: "codex",
		homepage: "https://github.com/openai/codex",
		providers: ["openai"],
		login:
			'[ -n "$OPENAI_API_KEY" ] && printenv OPENAI_API_KEY | codex login --with-api-key >/dev/null 2>&1',
		command: (prompt, resume) =>
			resume
				? `codex exec --skip-git-repo-check --full-auto resume --last ${quote(prompt)}`
				: `codex exec --skip-git-repo-check --full-auto ${quote(prompt)}`,
		interactive: "codex",
		policy:
			"Edits files and runs commands in the project without asking (--full-auto).",
	},
	{
		id: "claude",
		name: "Claude Code",
		vendor: "Anthropic",
		description:
			"Anthropic's agentic coding tool. Plans, edits files and runs commands. Works with an Anthropic or OpenRouter key.",
		npm: "@anthropic-ai/claude-code",
		bin: "claude",
		homepage: "https://github.com/anthropics/claude-code",
		providers: ["anthropic", "openrouter"],
		env(provider, key, model) {
			if (provider !== "openrouter") return { ANTHROPIC_API_KEY: key };
			const env = {
				ANTHROPIC_BASE_URL: "https://openrouter.ai/api",
				ANTHROPIC_AUTH_TOKEN: key,
				ANTHROPIC_API_KEY: "",
			};
			if (model?.startsWith("anthropic/")) env.ANTHROPIC_MODEL = model;
			return env;
		},
		command: (prompt, resume) =>
			`claude -p ${resume ? "-c " : ""}--permission-mode acceptEdits ${quote(prompt)}`,
		interactive: "claude",
		policy:
			"Edits files without asking; commands it is not allowed to run are refused (acceptEdits).",
	},
	{
		id: "gemini",
		name: "Gemini CLI",
		vendor: "Google",
		description:
			"Google's open-source agent for the terminal, powered by Gemini. The free Gemini API key is enough.",
		npm: "@google/gemini-cli",
		bin: "gemini",
		homepage: "https://github.com/google-gemini/gemini-cli",
		providers: ["gemini"],
		command: (prompt) => `gemini --yolo -p ${quote(prompt)}`,
		interactive: "gemini",
		policy: "Approves every edit and command by itself (--yolo).",
	},
	{
		id: "qwen",
		name: "Qwen Code",
		vendor: "Alibaba Qwen",
		description:
			"Open-source coding agent tuned for Qwen3-Coder. Works with OpenRouter (free models too) or any OpenAI-compatible key.",
		npm: "@qwen-code/qwen-code",
		bin: "qwen",
		homepage: "https://github.com/QwenLM/qwen-code",
		providers: ["openrouter", "openai", "deepseek", "groq"],
		env(provider, key, model) {
			const base = {
				openrouter: [OPENROUTER, "qwen/qwen3-coder"],
				openai: ["https://api.openai.com/v1", "gpt-4.1-mini"],
				deepseek: ["https://api.deepseek.com/v1", "deepseek-chat"],
				groq: ["https://api.groq.com/openai/v1", "qwen/qwen3-32b"],
			}[provider] || [OPENROUTER, "qwen/qwen3-coder"];
			return {
				OPENAI_API_KEY: key,
				OPENAI_BASE_URL: base[0],
				OPENAI_MODEL: model || base[1],
			};
		},
		command: (prompt) => `qwen --yolo -p ${quote(prompt)}`,
		interactive: "qwen",
		policy: "Approves every edit and command by itself (--yolo).",
	},
	{
		id: "opencode",
		name: "OpenCode",
		vendor: "SST",
		description:
			"Open-source coding agent that works with many providers and models.",
		npm: "opencode-ai",
		bin: "opencode",
		homepage: "https://github.com/sst/opencode",
		providers: ["anthropic", "openai", "gemini", "openrouter", "groq"],
		command: (prompt, resume) =>
			`opencode run ${resume ? "-c " : ""}${quote(prompt)}`,
		interactive: "opencode",
		policy:
			"Follows OpenCode's own permission settings, which allow edits and commands by default.",
	},
	{
		id: "copilot",
		name: "GitHub Copilot CLI",
		vendor: "GitHub",
		description:
			"GitHub's coding agent in the terminal. Needs a Copilot plan and a GitHub token with the Copilot Requests permission.",
		npm: "@github/copilot",
		bin: "copilot",
		homepage: "https://github.com/github/copilot-cli",
		providers: [],
		token: "github",
		env: (provider, key) => ({ GH_TOKEN: key, GITHUB_TOKEN: key }),
		command: (prompt, resume) =>
			`copilot ${resume ? "--continue " : ""}--allow-all-tools -p ${quote(prompt)}`,
		interactive: "copilot",
		policy: "Allows every tool without asking (--allow-all-tools).",
	},
];

/** Environment variables each provider key is exported as by default. */
export const KEY_ENV = {
	openai: ["OPENAI_API_KEY"],
	anthropic: ["ANTHROPIC_API_KEY"],
	gemini: ["GEMINI_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY"],
	openrouter: ["OPENROUTER_API_KEY"],
	groq: ["GROQ_API_KEY"],
	deepseek: ["DEEPSEEK_API_KEY"],
};

export function quote(value) {
	return `'${String(value).replaceAll("'", `'"'"'`)}'`;
}
