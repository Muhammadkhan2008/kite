/**
 * What the agent does right now, for everything outside its chat: the button
 * in the header and Android's notifications.
 *
 * @typedef {object} AgentStatus
 * @property {"idle"|"working"|"asking"|"done"|"failed"} state
 * @property {string} text the step, the question, the answer or the failure
 * @property {string} [question] tells one question from the next
 * @property {("allow"|"deny")[]} [choices] the answers that are safe to give
 * without seeing the chat
 * @property {(choice: "allow"|"deny") => void} [decide] answers the question
 */

/** @type {Set<(status: AgentStatus) => void>} */
const listeners = new Set();
/** @type {AgentStatus} */
let status = { state: "idle", text: "" };
let stopTask = null;
let questions = 0;

export default {
	get current() {
		return status;
	},

	/** @param {() => void} stop ends the task */
	begin(stop) {
		stopTask = stop;
		change({ state: "working", text: "Thinking" });
	},

	work(text) {
		if (stopTask) change({ state: "working", text });
	},

	/**
	 * @param {string} text
	 * @param {("allow"|"deny")[]} [choices]
	 * @param {(choice: "allow"|"deny") => void} [decide]
	 */
	ask(text, choices = [], decide) {
		if (!stopTask) return;
		const question = `q${++questions}`;
		change({ state: "asking", text, choices, decide, question });
	},

	/** @param {"done"|"failed"|"idle"} state idle: the user ended it */
	end(state, text = "") {
		stopTask = null;
		change({ state, text });
	},

	/** The user looked at the result. */
	seen() {
		if (!stopTask && status.state !== "idle") {
			change({ state: "idle", text: "" });
		}
	},

	stop() {
		stopTask?.();
	},

	/** @returns {() => void} ends it */
	onChange(listener) {
		listeners.add(listener);
		return () => listeners.delete(listener);
	},
};

function change(next) {
	status = next;
	for (const listener of listeners) listener(next);
}
