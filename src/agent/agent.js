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
 * @property {(call: object, tool: object, workspace: object) => Promise<"allow"|"always"|"deny">} onApproval
 * @property {(workspace: object) => void} [onProjectChange] the project changed, so the conversation restarted
 * @property {(step: number) => void} [onStep]
 */

/**
 * A conversation with the coding agent. Keeps history across turns.
 */
export default class Agent {
	/** @type {import("./adapters").AgentMessage[]} */
	messages = [];
	/** Grants from "Always", keyed by project, permission mode and tool. */
	alwaysAllowed = new Set();
	/** URL of the project this conversation belongs to. */
	project = null;
	/** aiConfig.modeChanges when the "Always" grants were given. */
	#grantEpoch = null;

	/**
	 * Runs the agent until it answers without calling a tool.
	 * @param {string} prompt
	 * @param {AgentEvents} events
	 * @param {AbortSignal} signal
	 */
	async run(prompt, events, signal) {
		const workspace = await this.#workspace(events);
		this.messages.push({ role: "user", content: prompt });
		await this.#loop(workspace, events, signal);
	}

	/**
	 * Continues after a failed or stopped request without repeating finished
	 * tool calls: the conversation already holds their results.
	 */
	async resume(events, signal) {
		if (!this.canResume) throw new Error("Nothing to resume");
		const workspace = await getWorkspace();
		if (this.project && this.project !== workspace.url) {
			// The unfinished task belongs to its own project: never continue it
			// somewhere else.
			throw Object.assign(
				new Error(
					`This task started in another project (${projectName(this.project)}). Switch back to it to continue, or start a new task here.`,
				),
				{ code: "project-mismatch", project: this.project },
			);
		}
		this.project = workspace.url;
		await this.#loop(workspace, events, signal);
	}

	/** True when the last turn ended before the model gave its answer. */
	get canResume() {
		const last = this.messages[this.messages.length - 1];
		return !!last && last.role !== "assistant";
	}

	reset() {
		this.messages = [];
		this.alwaysAllowed.clear();
		this.project = null;
		this.#grantEpoch = null;
	}

	async #workspace(events) {
		const workspace = await getWorkspace();
		if (this.project && this.project !== workspace.url) {
			// A new project starts a new conversation; an unfinished request from
			// the old project is dropped, not carried over.
			this.reset();
			events.onProjectChange?.(workspace);
		}
		this.project = workspace.url;
		return workspace;
	}

	async #loop(workspace, events, signal) {
		const system = systemPrompt(workspace);
		const specs = tools.map(({ name, description, parameters }) => ({
			name,
			description,
			parameters,
		}));

		for (let step = 1; step <= MAX_STEPS; step++) {
			throwIfAborted(signal);
			events.onStep?.(step);
			const reply = await complete({
				system,
				messages: this.messages,
				tools: specs,
				signal,
			});
			throwIfAborted(signal);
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
			try {
				for (const call of reply.toolCalls) {
					throwIfAborted(signal);
					results.push(await this.#runTool(call, workspace, events, signal));
				}
			} finally {
				// Every call gets a result, so the conversation stays valid and a
				// resume never repeats a finished action.
				for (const call of reply.toolCalls.slice(results.length)) {
					results.push(
						toolResult(call, "Not run: the user stopped the task.", true),
					);
				}
				this.messages.push({ role: "tool", results });
			}
		}
		events.onText(
			`Stopped after ${MAX_STEPS} steps. Say "continue" to let me keep going.`,
		);
	}

	async #runTool(call, workspace, events, signal) {
		const tool = getTool(call.name);
		if (!tool) {
			return toolResult(call, `Unknown tool: ${call.name}`, true);
		}
		if (this.#needsApproval(tool, workspace)) {
			const asked = grantKey(tool, workspace);
			const epoch = aiConfig.modeChanges;
			const decision = await events.onApproval(call, tool, workspace);
			throwIfAborted(signal);
			// A decision made while the mode changed (even and back) is not kept.
			if (
				decision === "always" &&
				epoch === aiConfig.modeChanges &&
				asked === grantKey(tool, workspace)
			) {
				this.alwaysAllowed.add(asked);
				this.#grantEpoch = epoch;
			}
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
			if (error?.name === "AbortError" || signal?.aborted) {
				events.onToolEnd(
					call,
					toolResult(call, error?.message || "Stopped.", true),
				);
				throw error?.name === "AbortError" ? error : abortError();
			}
			result = toolResult(call, `Error: ${error?.message || error}`, true);
		}
		events.onToolEnd(call, result);
		return result;
	}

	#needsApproval(tool, workspace) {
		if (tool.risk === "read") return false;
		// Any permission-mode change, even Ask → Edits → Ask, clears "Always".
		if (
			this.#grantEpoch !== null &&
			this.#grantEpoch !== aiConfig.modeChanges
		) {
			this.alwaysAllowed.clear();
			this.#grantEpoch = null;
		}
		if (this.alwaysAllowed.has(grantKey(tool, workspace))) return false;
		const mode = permissionMode();
		if (mode === "auto") return false;
		if (mode === "edits") return tool.risk === "command";
		return true;
	}
}

/** An "Always" only covers one tool, in one project, under one mode. */
function grantKey(tool, workspace) {
	return `${workspace.url}\n${permissionMode()}\n${tool.name}`;
}

function projectName(url) {
	return decodeURIComponent(
		String(url).split("/").filter(Boolean).pop() || url,
	);
}

function permissionMode() {
	return aiConfig.value.permissionMode || "edits";
}

function throwIfAborted(signal) {
	if (signal?.aborted) throw abortError();
}

function abortError() {
	return Object.assign(new Error("Stopped"), { name: "AbortError" });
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
				: " The terminal cannot reach it (storage-access folder), so shell commands cannot run here; use the file tools and tell the user to open the folder from phone storage if commands are needed."
		}`,
		"Alpine has busybox and apk. Install what you need, e.g. `apk add nodejs npm python3 git build-base`. Use run_command for commands that finish. For dev and static servers use start_server (it shows in the Run panel, reuses a running one and reports a busy port) and stop_server; use start_in_terminal only for interactive programs and watchers.",
		"Processes: stop only what you started, by the PID you saved (e.g. `cmd & echo $! > .kite-pid`). Never use pkill, killall or `pgrep -f ... | kill`: they can stop other projects. If a port is busy, report what holds it instead of killing it.",
		"Rules: look before you change (list_files, read_file). Prefer edit_file for small changes and write_file for new files. Write complete, working code, never placeholders. After a change, verify it by running it or its tests when possible. Keep messages short; the user reads on a phone. Finish with a brief summary of what you did.",
		custom ? `User instructions:\n${custom}` : "",
	]
		.filter(Boolean)
		.join("\n\n");
}
