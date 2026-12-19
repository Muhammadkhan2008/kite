/**
 * Coding-agent CLIs Kite can install in Alpine and drive from a chat panel.
 * Each one runs non-interactively: one command per message, with the user's
 * own provider key passed in the environment.
 *
 * @typedef {object} AgentCli
 * @property {string} id
 * @property {string} name
 * @property {string} vendor
 * @property {string} description
 * @property {string} badge two letters shown as the sidebar icon
 * @property {string} npm package installed with `npm install -g`
 * @property {string} bin
 * @property {string[]} providers AI provider ids whose keys it can use
 * @property {(prompt: string, resume: boolean) => string} command
 * @property {string} [login] runs before each message, e.g. to store the key
 */

/** @type {AgentCli[]} */
export default [
	{
		id: "codex",
		name: "Codex CLI",
		vendor: "OpenAI",
		description:
			"OpenAI's coding agent. Reads your project, edits files and runs commands.",
		badge: "Cx",
		npm: "@openai/codex",
		bin: "codex",
		providers: ["openai"],
		login:
			'[ -n "$OPENAI_API_KEY" ] && printenv OPENAI_API_KEY | codex login --with-api-key >/dev/null 2>&1',
		command: (prompt, resume) =>
			resume
				? `codex exec --skip-git-repo-check --full-auto resume --last ${quote(prompt)}`
				: `codex exec --skip-git-repo-check --full-auto ${quote(prompt)}`,
	},
	{
		id: "claude",
		name: "Claude Code",
		vendor: "Anthropic",
		description:
			"Anthropic's agentic coding tool. Plans, edits files and runs commands.",
		badge: "CC",
		npm: "@anthropic-ai/claude-code",
		bin: "claude",
		providers: ["anthropic"],
		command: (prompt, resume) =>
			`claude -p ${resume ? "-c " : ""}--permission-mode acceptEdits ${quote(prompt)}`,
	},
	{
		id: "opencode",
		name: "OpenCode",
		vendor: "SST",
		description:
			"Open-source coding agent that works with many providers and models.",
		badge: "OC",
		npm: "opencode-ai",
		bin: "opencode",
		providers: ["anthropic", "openai", "gemini", "openrouter", "groq"],
		command: (prompt, resume) =>
			`opencode run ${resume ? "-c " : ""}${quote(prompt)}`,
	},
	{
		id: "gemini",
		name: "Gemini CLI",
		vendor: "Google",
		description:
			"Google's open-source agent for the terminal, powered by Gemini.",
		badge: "Gm",
		npm: "@google/gemini-cli",
		bin: "gemini",
		providers: ["gemini"],
		command: (prompt) => `gemini --yolo -p ${quote(prompt)}`,
	},
];

/** Environment variable each provider key is exported as. */
export const KEY_ENV = {
	openai: ["OPENAI_API_KEY"],
	anthropic: ["ANTHROPIC_API_KEY"],
	gemini: ["GEMINI_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY"],
	openrouter: ["OPENROUTER_API_KEY"],
	groq: ["GROQ_API_KEY"],
};

export function quote(value) {
	return `'${String(value).replaceAll("'", `'"'"'`)}'`;
}
