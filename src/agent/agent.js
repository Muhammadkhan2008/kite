import aiConfig from "ai/config";
import { checkSystemOnce } from "ai/systemCheck";
import connectors from "connectors/index";
import outsideTools from "mcp/index";
import decodeText from "utils/decodeText";
import complete from "./adapters";
import agentWorkspace from "./agentWorkspace";
import readArguments from "./arguments";
import ChangeSet from "./changes";
import { withCommand } from "./commands";
import {
	compactHistory,
	cutOffText,
	openPlanNote,
	planNote,
	projectSnapshot,
	RepeatGuard,
} from "./context";
import { FoundTools } from "./findTools";
import newSite from "./newSite";
import { lacksAccess, phoneFolderHint } from "./phoneFolder";
import { isPlanning, NOT_YET } from "./planMode";
import projectRules from "./projectRules";
import riskyCommand from "./riskyCommand";
import fittingSkills, { skillsText } from "./skills/fitting";
import skillsOf, { skillNames } from "./skills/index";
import { openTools } from "./skillTool";
import systemPrompt from "./systemPrompt";
import tools, { getTool } from "./tools";
import withoutSecrets from "./withoutSecrets";

/** Room for a whole website with its backend, and an end for a task that goes in circles. */
const MAX_STEPS = 200;
/** Times an answer cut off at the token limit is continued for the user. */
const MAX_CONTINUES = 2;

const NOT_RUN = "Not run: the user stopped the task.";
const CUT_OFF =
	"Stopped by the user while it ran. Check what it did before you run it again.";
const SAID =
	"[Kite: the user says this while you work. Take it into account, and finish what you were doing unless it says otherwise.]";
const GO_ON =
	"[Kite: the task was interrupted, and the user now wants you to go on. Continue from the last finished step and do not repeat what is done.]";

/**
 * @typedef {"plan"|"ask"|"edits"|"auto"} PermissionMode
 * plan: the agent only reads, and answers with a plan; ask: every edit and command needs approval; edits: file edits run without
 * asking, commands, deletes and outside tools still ask; auto: nothing asks.
 */

/**
 * @typedef {object} AgentEvents
 * @property {(text: string, thought?: string) => void} onText model wrote text
 * @property {(draft: {text: string, thought?: string, toolCalls: object[]}) => void} [onDraft] the answer so far
 * @property {(call: object, tool: object, skip: () => void) => void} onToolStart skip ends only this step
 * @property {(call: object, text: string) => void} [onToolOutput] new output of a running command
 * @property {(call: object, result: {content: string, isError: boolean, took?: number, added?: number, removed?: number, stopped?: boolean}) => void} onToolEnd
 * @property {(call: object, tool: object, workspace: object, danger: string) => Promise<"allow"|"always"|"deny">} onApproval
 * @property {(workspace: object) => Promise<"granted"|"later">} [onStorageAccess] Android refuses commands in this project
 * @property {(workspace: object) => void} [onProjectChange] the project changed, so the conversation restarted
 * @property {(message: object) => void} [onSent] the user's message is in the conversation
 * @property {(message: object) => void} [onSaid] the model reads what the user said while it worked
 * @property {(files: Array<{path: string, url: string}>) => void} [onRules] the project's rule files this conversation follows
 * @property {(names: string[]) => void} [onSkills] the skills Kite chose for this message
 * @property {(server: string, news: string) => void} [onOutsideNews] an outside server is slow or cannot be used
 * @property {(step: number) => void} [onStep]
 * @property {(steps: Array<{text: string, status: string}>) => void} [onPlan]
 * @property {(attempt: number, reason: string) => void} [onRetry] a model request is retried
 * @property {(changes: ChangeSet, workspace: object) => void} [onChanges] the task ended with file changes to review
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
	/** Files the current task changed; a resume keeps adding to it. */
	changes = new ChangeSet();
	/** What every task of this conversation changed. */
	changeSets = [];
	/**
	 * What the user says while a task runs, for the model's next step.
	 * @type {Array<{prompt: string, images: string[], onRead: () => void}>}
	 */
	said = [];
	/** What the user did to the agent's edits since its last turn. */
	#notes = [];
	/** Names of the rule files the user was told about. */
	#rules = "";
	/** Tools of the servers the user connected, for the running task. */
	#outside = [];
	#found = new FoundTools();
	/** The user was asked for "All files access" and did not turn it on. */
	#saidLater = false;

	/**
	 * Runs the agent until it answers without calling a tool.
	 * @param {string} prompt
	 * @param {AgentEvents} events
	 * @param {AbortSignal} signal
	 * @param {string[]} [images] pictures for the model, as data URLs
	 */
	async run(prompt, events, signal, images = []) {
		const workspace = await this.#workspace(events);
		// The first message of a conversation carries a look at the project.
		const context = this.messages.length
			? ""
			: await projectSnapshot(workspace, getTool, {
					privateFiles: onKiteCloud(),
				});
		const task = await withCommand(prompt, workspace);
		const skills = await this.#fitting(prompt, workspace);
		const notes = this.#notes.splice(0).join("\n");
		this.changes = new ChangeSet();
		this.changeSets.push(this.changes);
		const message = {
			role: "user",
			content: [notes, task, skillsText(skills), context]
				.filter(Boolean)
				.join("\n\n"),
			prompt,
			...(skills.length && { skills: skills.map(({ name }) => name) }),
			changes: this.changes.id,
			...(images.length && { images }),
		};
		this.messages.push(message);
		events.onSent?.(message);
		if (skills.length) events.onSkills?.(message.skills);
		await this.#reviewed(workspace, events, signal);
	}

	/**
	 * Tells the model, with the next message, what the user did with its
	 * edits (for example that a file was undone), so it does not assume them.
	 */
	note(text) {
		this.#notes.push(`[Kite: ${text}]`);
	}

	/** Runs the loop, then offers the task's file changes for review. */
	async #reviewed(workspace, events, signal) {
		try {
			await this.#loop(workspace, events, signal);
		} finally {
			// Also after an error or Stop: whatever was written can be undone.
			if (this.changes.files.length)
				events.onChanges?.(this.changes, workspace);
		}
	}

	/**
	 * Continues after a failed or stopped request without repeating finished
	 * tool calls: the conversation already holds their results.
	 */
	async resume(events, signal) {
		if (!this.canResume) throw new Error("Nothing to resume");
		const workspace = await agentWorkspace();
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
		// After "the user stopped the task" a model would just say goodbye.
		if (this.messages.at(-1).cutOff) {
			this.messages.push({ role: "user", auto: true, content: GO_ON });
		}
		await this.#reviewed(workspace, events, signal);
	}

	/** True when the last turn ended before the model gave its answer. */
	get canResume() {
		const last = this.messages[this.messages.length - 1];
		return !!last && last.role !== "assistant";
	}

	reset() {
		this.messages = [];
		this.alwaysAllowed.clear();
		this.#found.clear();
		this.project = null;
		this.#grantEpoch = null;
		this.changes = new ChangeSet();
		this.changeSets = [];
		this.#notes = [];
		this.#rules = "";
		this.#saidLater = false;
	}

	/** What restore() needs to go on later, also after Android ended Kite. */
	get state() {
		return {
			messages: this.messages,
			project: this.project,
			notes: this.#notes,
			changeSets: this.changeSets.filter(({ files }) => files.length),
		};
	}

	/** What the tasks from this message on changed, oldest first. */
	changesSince(message) {
		const tasks = this.messages
			.slice(this.messages.indexOf(message))
			.map(({ changes }) => changes);
		return this.changeSets.filter(({ id }) => tasks.includes(id));
	}

	/** The state before the user sent this message, for restore(). */
	stateBefore(message) {
		const later = this.changesSince(message);
		return {
			messages: this.messages.slice(0, this.messages.indexOf(message)),
			project: this.project,
			changeSets: this.changeSets.filter((changes) => !later.includes(changes)),
		};
	}

	/** Goes on with a saved conversation. "Always" has to be given again. */
	restore({ messages, project, notes = [], changeSets = [] }) {
		this.reset();
		this.messages = withResults(messages);
		this.project = project;
		this.#notes = notes;
		this.changeSets = changeSets.map(ChangeSet.from);
		const task = this.messages.findLast((it) => it.changes)?.changes;
		const changes = this.changeSets.find(({ id }) => id === task);
		if (changes) {
			this.changes = changes;
		} else if (task) {
			this.changes.id = task;
			this.changeSets.push(this.changes);
		}
	}

	async #workspace(events) {
		const workspace = await agentWorkspace();
		if (this.project && this.project !== workspace.url) {
			// A new project starts a new conversation; an unfinished request from
			// the old project is dropped, not carried over.
			events.onProjectChange?.(workspace);
			this.reset();
		}
		this.project = workspace.url;
		return workspace;
	}

	async #loop(workspace, events, signal) {
		const rules = await projectRules(workspace);
		this.#tellRules(rules.files, events);
		const fromServers = await outsideTools(workspace, signal, (server, news) =>
			events.onOutsideNews?.(server, news),
		);
		this.#outside = [...connectors.tools(), ...fromServers];
		const skills = skillNames(await skillsOf(workspace));
		await checkSystemOnce(signal);
		throwIfAborted(signal);
		const guard = new RepeatGuard();
		let continues = 0;
		for (let step = 1; step <= MAX_STEPS; step++) {
			throwIfAborted(signal);
			await this.#readSaid(workspace, events);
			events.onStep?.(step);
			const messages = compactHistory(this.messages);
			const isPlan = isPlanning();
			const reply = await complete({
				system: systemPrompt(workspace, rules.text, this.#outside, skills),
				messages: onKiteCloud()
					? await withoutSecrets(messages, workspace)
					: messages,
				tools: this.#specs(workspace),
				signal,
				onRetry: events.onRetry,
				onDraft: events.onDraft,
				onUsage: events.onUsage,
			});
			throwIfAborted(signal);
			this.messages.push({
				role: "assistant",
				content: reply.text,
				toolCalls: reply.toolCalls,
				// What this model wants back with the results (its thoughts).
				...(reply.carry && { carry: reply.carry }),
				...(reply.source && { source: reply.source }),
				...(isPlan && !reply.toolCalls.length && { isPlan }),
			});
			if (reply.text || reply.thought) {
				events.onText(reply.text, reply.thought);
			}
			if (!reply.toolCalls.length) {
				// A text answer cut off at the token limit: ask for the rest.
				if (reply.truncated && reply.text.trim() && continues < MAX_CONTINUES) {
					continues++;
					this.messages.push({
						role: "user",
						auto: true,
						content:
							"[Kite: your answer was cut off at the token limit. Continue exactly where you stopped.]",
					});
					continue;
				}
				if (!reply.text.trim()) {
					this.messages.pop();
					throw new Error(
						"The model sent an empty answer. Thinking models sometimes use every token before replying. Send again, raise Max tokens, or pick another model.",
					);
				}
				if (this.said.length) continue;
				const content = isPlan ? "" : openPlanNote(this.messages);
				if (!content) return;
				this.messages.push({
					role: "user",
					auto: true,
					isReminder: true,
					content,
				});
				continue;
			}

			const results = [];
			let unfinished = NOT_RUN;
			try {
				for (const call of reply.toolCalls) {
					throwIfAborted(signal);
					if (reply.truncated && call.args?.unparsedArguments !== undefined) {
						const result = toolResult(call, cutOffText(), true);
						events.onToolEnd(call, result);
						results.push(result);
						continue;
					}
					const result = await this.#runTool(call, workspace, events, signal);
					result.content += guard.check(call, result);
					results.push(result);
				}
			} catch (error) {
				if (error.whileRunning) unfinished = CUT_OFF;
				throw error;
			} finally {
				// Every call gets a result, so the conversation stays valid and a
				// resume never repeats a finished action.
				const cutOff = results.length < reply.toolCalls.length;
				for (const call of reply.toolCalls.slice(results.length)) {
					results.push(toolResult(call, unfinished, true));
					unfinished = NOT_RUN;
				}
				results.at(-1).content += planNote(this.messages);
				if (results.some(({ images }) => images)) dropPictures(this.messages);
				this.messages.push({
					role: "tool",
					results,
					...(cutOff && { cutOff }),
				});
			}
			if (guard.isStuck) {
				throw paused(
					"Paused: the model repeats the same steps and gets nowhere. Tell it what to do next, or pick another model.",
				);
			}
		}
		throw paused(
			`Paused after ${MAX_STEPS} steps, so that no task runs on without you. Its finished steps are kept.`,
		);
	}

	async #readSaid(workspace, events) {
		while (this.said.length) {
			const [words] = this.said;
			const { prompt, images, onRead } = words;
			const task = await withCommand(prompt, workspace);
			// The user can take words back until they are read.
			if (this.said[0] !== words) continue;
			this.said.shift();
			const message = {
				role: "user",
				said: true,
				content: `${task}\n\n${SAID}`,
				prompt,
				...(images.length && { images }),
			};
			this.messages.push(message);
			onRead();
			events.onSaid?.(message);
		}
	}

	/** The tools as the model sees them. */
	#specs(workspace) {
		return [...tools, ...this.#found.list, ...this.#outside]
			.filter((tool) => !tool.isFor || tool.isFor(workspace))
			.filter((tool) => tool.risk === "read" || !isPlanning())
			.map(({ name, description, parameters }) => ({
				name,
				description:
					typeof description === "function"
						? description(workspace)
						: description,
				parameters,
			}));
	}

	/** Skills for this message that the conversation does not have yet. */
	async #fitting(prompt, workspace) {
		// The user picked one: "/website …".
		if (prompt.startsWith("/")) return [];
		const given = this.messages.flatMap(({ skills = [] }) => skills);
		const left = (await skillsOf(workspace)).filter(
			({ name }) => !given.includes(name),
		);
		const skills = fittingSkills(prompt, left, workspace);
		const text = skills.map((skill) => skill.text).join();
		await openTools(text, workspace, this.#found);
		return skills;
	}

	#tellRules(files, events) {
		const names = files.map(({ path }) => path).join("\n");
		if (names && names !== this.#rules) events.onRules?.(files);
		this.#rules = names;
	}

	async #runTool(call, workspace, events, signal) {
		const tool =
			getTool(call.name) ||
			this.#outside.find((it) => it.name === call.name) ||
			(await this.#found.get(call.name, workspace));
		if (!tool) {
			return toolResult(call, `Unknown tool: ${call.name}`, true);
		}
		if (tool.risk !== "read" && isPlanning()) {
			const result = toolResult(call, NOT_YET, true);
			events.onToolEnd(call, result);
			return result;
		}
		const { args, problem } = readCall(tool, call);
		if (problem) {
			const result = toolResult(call, problem, true);
			events.onToolEnd(call, result);
			return result;
		}
		call.args = args;
		// Broad kills and deletes ask every time, whatever was allowed before.
		const danger =
			tool.risk === "command"
				? riskyCommand(call.command ?? args.command, folderOf(workspace))
				: "";
		const site = newSite(tool, args, this.messages);
		if (danger || this.#needsApproval(tool, workspace, site)) {
			const asked = grantKey(tool, workspace, site);
			const epoch = aiConfig.modeChanges;
			const decision = await events.onApproval(call, tool, workspace, {
				danger,
				site,
			});
			throwIfAborted(signal);
			// A decision made while the mode changed (even and back) is not kept.
			if (
				decision === "always" &&
				!danger &&
				epoch === aiConfig.modeChanges &&
				asked === grantKey(tool, workspace, site)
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
		const hasNoAccess = await this.#withoutAccess(tool, workspace, events);
		throwIfAborted(signal);
		const step = stepSignal(signal);
		events.onToolStart(call, tool, step.skip);
		const started = Date.now();
		let result;
		/** Numbers for the user, next to the text for the model. */
		const facts = {};
		try {
			const content = await tool.run(args, {
				workspace,
				signal: step.signal,
				events,
				onOutput: (text) => events.onToolOutput?.(call, text),
				report: (more) => Object.assign(facts, more),
				changes: this.changes,
				found: this.#found,
				privateFiles: onKiteCloud(),
				moveTo: (next) => this.#moveTo(next, workspace),
			});
			result = toolResult(call, content, false);
		} catch (error) {
			if (step.isSkipped && !signal?.aborted) {
				result = toolResult(call, skipped(error), true);
				facts.stopped = true;
			} else if (error?.name === "AbortError" || signal?.aborted) {
				events.onToolEnd(
					call,
					toolResult(call, error?.message || "Stopped.", true),
				);
				throw Object.assign(
					error?.name === "AbortError" ? error : abortError(),
					{ whileRunning: true },
				);
			}
			result ??= toolResult(call, `Error: ${error?.message || error}`, true);
		} finally {
			step.end();
		}
		result.content += phoneFolderHint(result.content, workspace, hasNoAccess);
		Object.assign(result, facts, { took: Date.now() - started });
		events.onToolEnd(call, result);
		return result;
	}

	/** Asks once per conversation, when a command needs it. */
	async #withoutAccess(tool, workspace, events) {
		if (
			!(await lacksAccess(
				tool.commandOf ? "run_command" : tool.name,
				workspace,
			))
		)
			return false;
		if (this.#saidLater || !events.onStorageAccess) return true;
		this.#saidLater = (await events.onStorageAccess(workspace)) !== "granted";
		return this.#saidLater;
	}

	/** The task goes on in another folder, with everything it knows. */
	#moveTo(next, workspace) {
		Object.assign(workspace, next);
		this.project = next.url;
	}

	#needsApproval(tool, workspace, site) {
		if (tool.risk === "read" && !site) return false;
		// Any permission-mode change, even Ask → Edits → Ask, clears "Always".
		if (
			this.#grantEpoch !== null &&
			this.#grantEpoch !== aiConfig.modeChanges
		) {
			this.alwaysAllowed.clear();
			this.#grantEpoch = null;
		}
		if (this.alwaysAllowed.has(grantKey(tool, workspace, site))) return false;
		const mode = permissionMode();
		if (mode === "auto") return false;
		if (mode === "edits") return tool.risk !== "edit";
		return true;
	}
}

/** An "Always" only covers one tool, or one site, in one project and mode. */
function grantKey(tool, workspace, site) {
	const what = site ? [site] : [tool.grant || tool.name, tool.place];
	return [workspace.url, permissionMode(), ...what].join("\n");
}

/** The arguments, and in `call.command` the shell command a tool makes. */
function readCall(tool, call) {
	const { args, problem } = readArguments(tool, call.args);
	if (problem || !tool.commandOf) return { args, problem };
	try {
		call.command = tool.commandOf(args);
		return { args, problem: "" };
	} catch (error) {
		return { args, problem: `Not run: ${error.message}` };
	}
}

function projectName(url) {
	return decodeText(String(url).split("/").filter(Boolean).pop() || url);
}

function permissionMode() {
	return aiConfig.value.permissionMode || "edits";
}

/** With Kite Cloud, secret files never leave the phone. */
function onKiteCloud() {
	return !!aiConfig.activeProvider?.()?.cloud;
}

/** Ends with the task, or alone when the user stops only this step. */
function stepSignal(signal) {
	const own = new AbortController();
	const stop = () => own.abort();
	const step = {
		signal: own.signal,
		isSkipped: false,
		skip() {
			step.isSkipped = true;
			own.abort();
		},
		end: () => signal?.removeEventListener("abort", stop),
	};
	signal?.addEventListener("abort", stop, { once: true });
	return step;
}

function skipped(error) {
	const doubt = error?.unconfirmed ? ` ${error.message}` : "";
	return `The user stopped this command.${doubt} The task goes on: do not run it again the same way; use another way, or say what is missing.`;
}

function throwIfAborted(signal) {
	if (signal?.aborted) throw abortError();
}

function abortError() {
	return Object.assign(new Error("Stopped"), { name: "AbortError" });
}

/** @param {string|{text: string, images: string[]}} content */
function toolResult(call, content, isError) {
	const { text = String(content), images } = Object(content);
	return {
		id: call.id,
		name: call.name,
		content: text,
		isError,
		...(images?.length && { images }),
	};
}

/** The task stopped by itself, and the user can let it go on. */
function paused(why) {
	return Object.assign(new Error(why), { code: "steps" });
}

/** Only the newest picture is sent again, so older ones need no memory. */
function dropPictures(messages) {
	for (const { results = [] } of messages) {
		for (const result of results) {
			if (result.images) result.images = [];
		}
	}
}

function folderOf({ vm, terminalPath }) {
	return vm ? vm.folder : terminalPath;
}

/** Kite was closed while these calls ran, so nobody knows how they ended. */
function withResults(messages) {
	const calls = messages.at(-1)?.toolCalls;
	if (!calls?.length) return messages;
	const text =
		"Unknown: Kite was closed while this ran. Check what it did before you run it again.";
	const results = calls.map((call) => toolResult(call, text, true));
	return [...messages, { role: "tool", results, cutOff: true }];
}
