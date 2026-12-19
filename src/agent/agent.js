import aiConfig from "ai/config";
import brand from "lib/brand";
import complete from "./adapters";
import tools, { getTool } from "./tools";
import { getWorkspace } from "./workspace";

const MAX_STEPS = 40;

/**
 * @typedef {"ask"|"edits"|"auto"} PermissionMode
 * ask: every edit and command needs approval; edits: file edits run without
 * asking, commands and deletes still ask; auto: nothing asks.
 */

/**
 * @typedef {object} AgentEvents
 * @property {(text: string) => void} onText model wrote text
 * @property {(call: object, tool: object) => void} onToolStart
 * @property {(call: object, result: {content: string, isError: boolean}) => void} onToolEnd
 * @property {(call: object, tool: object) => Promise<"allow"|"always"|"deny">} onApproval
 * @property {(step: number) => void} [onStep]
 */

/**
 * A conversation with the coding agent. Keeps history across turns.
 */
export default class Agent {
	/** @type {import("./adapters").AgentMessage[]} */
	messages = [];
	/** Tools the user allowed for the rest of the session. */
	alwaysAllowed = new Set();

	/**
	 * Runs the agent until it answers without calling a tool.
	 * @param {string} prompt
	 * @param {AgentEvents} events
	 * @param {AbortSignal} signal
	 */
	async run(prompt, events, signal) {
		const workspace = await getWorkspace();
		this.messages.push({ role: "user", content: prompt });
		const system = systemPrompt(workspace);
		const specs = tools.map(({ name, description, parameters }) => ({
			name,
			description,
			parameters,
		}));

		for (let step = 1; step <= MAX_STEPS; step++) {
			events.onStep?.(step);
			const reply = await complete({
				system,
				messages: this.messages,
				tools: specs,
				signal,
			});
			this.messages.push({
				role: "assistant",
				content: reply.text,
				toolCalls: reply.toolCalls,
			});
			if (reply.text) events.onText(reply.text);
			if (!reply.toolCalls.length) {
				if (!reply.text.trim()) {
					this.messages.pop();
					throw new Error(
						"The model sent an empty answer. Thinking models sometimes use every token before replying. Send again, raise Max tokens, or pick another model.",
					);
				}
				return;
			}

			const results = [];
			for (const call of reply.toolCalls) {
				results.push(await this.#runTool(call, workspace, events, signal));
			}
			this.messages.push({ role: "tool", results });
		}
		events.onText(
			`Stopped after ${MAX_STEPS} steps. Say "continue" to let me keep going.`,
		);
	}

	reset() {
		this.messages = [];
		this.alwaysAllowed.clear();
	}

	async #runTool(call, workspace, events, signal) {
		const tool = getTool(call.name);
		if (!tool) {
			return toolResult(call, `Unknown tool: ${call.name}`, true);
		}
		if (this.#needsApproval(tool)) {
			const decision = await events.onApproval(call, tool);
			if (decision === "always") this.alwaysAllowed.add(tool.name);
			if (decision === "deny") {
				const result = toolResult(call, "The user declined this action.", true);
				events.onToolEnd(call, result);
				return result;
			}
		}
		events.onToolStart(call, tool);
		let result;
		try {
			const content = await tool.run(call.args || {}, { workspace, signal });
			result = toolResult(call, content, false);
		} catch (error) {
			if (error?.name === "AbortError") throw error;
			result = toolResult(call, `Error: ${error?.message || error}`, true);
		}
		events.onToolEnd(call, result);
		return result;
	}

	#needsApproval(tool) {
		if (tool.risk === "read" || this.alwaysAllowed.has(tool.name)) return false;
		const mode = aiConfig.value.permissionMode || "edits";
		if (mode === "auto") return false;
		if (mode === "edits") return tool.risk === "command";
		return true;
	}
}

function toolResult(call, content, isError) {
	return { id: call.id, name: call.name, content: String(content), isError };
}

function systemPrompt(workspace) {
	const custom = aiConfig.value.agentInstructions?.trim();
	return [
		`You are the coding agent built into ${brand.name}, a code editor on an Android phone.`,
		"You complete tasks by calling tools: read and change files in the workspace and run shell commands in Alpine Linux (proot). Act, don't just describe.",
		`Workspace: "${workspace.name}". All file paths are relative to it.${
			workspace.terminalPath
				? ` In the terminal it is ${workspace.terminalPath}.`
				: " The terminal cannot reach it (storage-access folder), so commands run in /public."
		}`,
		"Alpine has busybox and apk. Install what you need, e.g. `apk add nodejs npm python3 git build-base`. Use run_command for commands that finish, start_in_terminal for servers and watchers.",
		"Rules: look before you change (list_files, read_file). Prefer edit_file for small changes and write_file for new files. Write complete, working code, never placeholders. After a change, verify it by running it or its tests when possible. Keep messages short; the user reads on a phone. Finish with a brief summary of what you did.",
		custom ? `User instructions:\n${custom}` : "",
	]
		.filter(Boolean)
		.join("\n\n");
}
