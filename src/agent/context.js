/**
 * Keeps long agent tasks moving: trims old tool output so requests stay
 * small, gives the model a first look at the project, and notices when the
 * same action keeps failing.
 */

const KEEP_RECENT = 6;
const OLD_RESULT_LIMIT = 1200;
/** Steps after which the user's view of the plan is out of date. */
const PLAN_AGE = 8;
/** Times a task that stops with open steps is sent on. */
const MAX_REMINDERS = 3;
/** Long enough to wait for a slow server by looking at its log. */
const STUCK_AFTER = 8;

/**
 * A copy of the conversation where tool results older than the last few
 * turns are shortened, but not a skill: its instructions are for the whole
 * task. The stored conversation is not changed.
 * @param {import("./adapters").AgentMessage[]} messages
 */
export function compactHistory(messages, keepRecent = KEEP_RECENT) {
	let toolTurns = 0;
	const out = [];
	for (let i = messages.length - 1; i >= 0; i--) {
		const message = messages[i];
		if (message.role !== "tool") {
			out.push(message);
			continue;
		}
		toolTurns++;
		out.push(
			toolTurns <= keepRecent
				? message
				: {
						...message,
						results: message.results.map((result) => ({
							...result,
							content:
								result.name === "use_skill"
									? result.content
									: shorten(result.content),
						})),
					},
		);
	}
	return out.reverse();
}

function shorten(content) {
	const text = String(content);
	if (text.length <= OLD_RESULT_LIMIT) return text;
	const cut = text.length - 900;
	return `${text.slice(0, 600)}\n… [${cut} characters trimmed from an earlier step; run the tool again if you need them] …\n${text.slice(-300)}`;
}

/**
 * What the model sees with the first message of a task: the top of the
 * project tree and what the user has open, so it does not spend steps
 * looking around.
 * @param {(name: string) => any} getTool
 * @param {{privateFiles?: boolean}} [options] leave the text of secret files out
 */
export async function projectSnapshot(workspace, getTool, options) {
	const context = { workspace, ...options };
	const parts = [];
	try {
		const tree = await getTool("list_files").run({ depth: 2 }, context);
		const lines = String(tree).split("\n");
		parts.push(
			`Project files (2 levels${lines.length > 80 ? ", first 80" : ""}):\n${lines.slice(0, 80).join("\n")}`,
		);
	} catch {
		// an unreadable folder is reported by the tools later
	}
	try {
		const editor = await getTool("get_editor_state").run({}, context);
		if (editor && !/^no file/i.test(editor))
			parts.push(`Editor: ${String(editor).slice(0, 1500)}`);
	} catch {
		// no editor in this context
	}
	return parts.length ? `[Context from Kite]\n${parts.join("\n\n")}` : "";
}

/** Notices steps that lead nowhere and tells the model to change course. */
export class RepeatGuard {
	#failures = new Map();
	#seen = new Set();
	/** Steps in a row that only brought answers this task already had. */
	#idle = 0;

	/** Even the notes did not help: every further step only costs the user. */
	get isStuck() {
		return this.#idle >= STUCK_AFTER;
	}

	/**
	 * @returns {string} a note to add to the result, or ""
	 */
	check(call, result) {
		const key = `${call.name}:${JSON.stringify(call.args || {})}`;
		const answer = `${key}\n${!!result.isError}\n${result.content}`;
		this.#idle = this.#seen.has(answer) ? this.#idle + 1 : 0;
		this.#seen.add(answer);
		if (!result.isError) {
			this.#failures.delete(key);
			// Once is no circle: a test that passes again after a change.
			if (this.#idle < 2) return "";
			return `\n\n[Kite: your last ${this.#idle} steps only gave answers you already had, and Kite pauses the task if that goes on. Do not ask the same things again: do the next part of the task, use other arguments, or finish and tell the user.]`;
		}
		const count = (this.#failures.get(key) || 0) + 1;
		this.#failures.set(key, count);
		if (count < 2) return "";
		return `\n\n[Kite: this exact call has now failed ${count} times. Do not repeat it. Read the error, check the file or folder, search the error with web_search, or try a different approach.]`;
	}
}

/**
 * Reminds the model of its checklist, which the user watches, when it worked
 * for a while without updating it.
 * @param {import("./adapters").AgentMessage[]} messages the last one has the calls of this step
 * @returns {string} a note to add to a result, or ""
 */
export function planNote(messages) {
	const { age, open } = planOf(messages);
	if (!open.length || !age || age % PLAN_AGE) return "";
	return `\n\n[Kite: the user follows your plan, and you last updated it ${age} steps ago. Still open there: ${open.join("; ")}. Call update_plan together with your next step.]`;
}

/**
 * Small models like to end with "Now I will write the page". Sends them on
 * while the plan of this task has open steps, but not past a question to the
 * user, and not again when the last reminder brought no step.
 * @param {import("./adapters").AgentMessage[]} messages the last one is the answer without a tool call
 * @returns {string} what to tell the model, or "" when the task is over
 */
export function openPlanNote(messages) {
	const task = messages.slice(
		messages.findLastIndex(({ role, auto }) => role === "user" && !auto),
	);
	const { open } = planOf(task);
	if (!open.length || /[?？؟][\s*_"')]*$/.test(task.at(-1).content)) return "";
	const reminders = task.filter(({ isReminder }) => isReminder);
	if (reminders.length >= MAX_REMINDERS) return "";
	const since = task.slice(task.indexOf(reminders.at(-1)) + 1);
	if (!since.some(({ toolCalls }) => toolCalls?.length)) return "";
	return `[Kite: you stopped, but your plan still has open steps: ${open.join("; ")}. Do the next one now with a tool call. If they are done, mark them with update_plan. If the user refused one or it cannot be done, say which one and why.]`;
}

/** The steps the last plan leaves open, and how many steps ago that was. */
function planOf(messages) {
	const steps = messages.filter(({ toolCalls }) => toolCalls?.length);
	const isPlan = ({ name }) => name === "update_plan";
	const at = steps.findLastIndex(({ toolCalls }) => toolCalls.some(isPlan));
	const plan = steps[at]?.toolCalls.findLast(isPlan).args?.steps;
	return {
		age: steps.length - 1 - at,
		open: [plan]
			.flat()
			.filter((step) => step && step.status !== "done")
			.map((step) => step.text || step)
			.filter((text) => typeof text === "string"),
	};
}

/** Result for a tool call whose arguments were cut off at the token limit. */
export function cutOffText() {
	return "Not run: your answer hit the output token limit and this call's arguments were cut off. Make smaller steps: write a big file in several parts (write_file for the first part, then edit_file to append), or ask the user to raise Max tokens.";
}
