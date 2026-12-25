import { copyText } from "builtins/editorUtils";
import approvalCard from "./approvalCard";
import duration from "./duration";
import { addUsage, usageText } from "./formats/usage";
import drawMessage, { liveDrawing } from "./messageBody";
import planCard from "./planCard";
import saidText from "./saidText";
import StepGroup from "./stepGroup";
import stickToEnd from "./stickToEnd";
import storageCard from "./storageCard";
import ToolCard from "./toolCard";
import waitingLine from "./waitingLine";

/** The agent's own checklist has its card; it needs no second one. */
const PLAN = "update_plan";
/** A task longer than this says how long it took. */
const SAY_TOOK = 15_000;

/**
 * Renders the agent conversation: bubbles, steps, approval prompts and the
 * answer while it is written.
 */
export default class Timeline {
	/** @type {HTMLElement} the messages */
	$el;
	/** @type {HTMLElement} above the message box: the way down and the plan */
	$foot;
	/** @type {((message: object) => void)|null} the user wants to change it */
	onEdit = null;
	/** @type {((question: string, answer: string) => void)|null} the user wants its code in the project */
	onApply = null;
	/** Approved approval cards, waiting to become their call's tool card. */
	#approved = new Map();
	#waiting = null;
	/** @type {StepGroup|null} the steps that follow each other right now */
	#steps = null;
	#plan = null;
	/** The answer that is being written. */
	#draft = null;
	/** The newest message of the user, and the newest answer. */
	#question = null;
	#asked = "";
	#answer = null;
	/** What the running task cost so far, when the provider tells. */
	#usage = null;
	#place;

	constructor() {
		this.$el = <div className="ai-messages scroll"></div>;
		const $down = (
			<button
				type="button"
				className="ai-to-end icon arrow_downward"
				aria-label="Go to the newest message"
				hidden
				onclick={() => this.#place.toEnd()}
			></button>
		);
		this.$foot = <div className="ai-foot">{$down}</div>;
		this.#place = stickToEnd(this.$el, (away) => {
			$down.hidden = !away;
		});
	}

	clear() {
		this.hideThinking();
		this.settle();
		this.$el.textContent = "";
		this.#approved.clear();
		this.#place.toEnd();
	}

	set hidden(value) {
		this.$el.hidden = value;
		this.$foot.hidden = value;
	}

	get isEmpty() {
		return !this.$el.children.length || !!this.$el.querySelector(".ai-empty");
	}

	/**
	 * @param {string} text
	 * @param {string[]} [images] data URLs
	 */
	userBubble(text, images) {
		this.settle();
		this.#asked = text;
		this.#question = this.said(text, images);
		this.#place.toEnd();
		return this.#question;
	}

	/** What the user said while the agent worked. */
	said(text, images = []) {
		const $bubble = <div className="ai-message user">{saidText(text)}</div>;
		$bubble.append(...images.map((url) => <img src={url} alt="Attached" />));
		$bubble.append(messageButtons([["copy", "Copy", () => copyText(text)]]));
		return this.#append($bubble);
	}

	/** The newest bubble is this message now, so it can be changed. */
	sent(message) {
		this.#question?.lastChild.append(
			messageButton("edit", "Edit and send again", () =>
				this.onEdit?.(message),
			),
		);
	}

	assistant(text = "") {
		const $message = <div className="ai-message assistant"></div>;
		if (text) this.#drawAnswer($message, text);
		return this.#append($message);
	}

	/** Shows the answer so far; the next assistantDone() completes it. */
	draft(text) {
		if (!this.#draft) {
			const $message = this.assistant();
			const drawing = liveDrawing($message, () => this.#place.follow());
			this.#draft = { $message, drawing };
		}
		this.#draft.drawing.write(text);
	}

	/** The whole answer, in place of its draft. */
	assistantDone(text) {
		const $message = this.#draft?.$message || this.assistant();
		this.#endDraft();
		this.#drawAnswer($message, text);
		this.#place.follow();
		return $message;
	}

	/** The answer did not come to its end. */
	dropDraft() {
		this.#draft?.$message.remove();
		this.#endDraft();
	}

	/**
	 * @param {string} text
	 * @param {boolean} [isError]
	 * @param {{label: string, run: () => void}|Array<{label: string, run: () => void}>} [actions] buttons under the text
	 */
	notice(text, isError, actions) {
		const list = [actions].flat().filter(Boolean);
		const $notice = (
			<div className={`ai-notice${isError ? " error" : ""}`}>
				<span>{text}</span>
			</div>
		);
		if (list.length) {
			$notice.append(
				<div className="ai-notice-actions">
					{list.map((action) => (
						<button
							type="button"
							className="ai-notice-action"
							onclick={() => {
								$notice.querySelector(".ai-notice-actions")?.remove();
								action.run();
							}}
						>
							{action.label}
						</button>
					))}
				</div>,
			);
		}
		return this.#append($notice);
	}

	custom($el) {
		return this.#append($el);
	}

	/** The newest answer, as it reads on screen. */
	get lastAnswer() {
		return this.#answer?.$message.textContent.trim() || "";
	}

	/** @param {import("./formats/usage").Usage} usage of one more answer */
	spent(usage) {
		this.#usage = this.#usage ? addUsage(this.#usage, usage) : usage;
	}

	/** How long a finished task took and what it cost, unless it was short. */
	took(ms) {
		const cost = this.#usage ? ` · ${usageText(this.#usage)}` : "";
		this.#usage = null;
		if (ms < SAY_TOOK) return;
		const text = `Worked for ${duration(ms)}${cost}`;
		this.#append(<div className="ai-took">{text}</div>);
	}

	/** What the model thought before it answered, folded, above the answer. */
	thought(text, took) {
		const $thought = (
			<details className="ai-thought">
				<summary>Thought for {duration(took)}</summary>
				<div>{text}</div>
			</details>
		);
		if (!this.#draft) return this.#append($thought);
		this.#draft.$message.before($thought);
		return $thought;
	}

	/**
	 * The agent's checklist. One card per task, updated in place.
	 * @param {Array<{text: string, status: "todo"|"doing"|"done"}>} steps
	 */
	plan(steps) {
		if (!this.#plan) {
			this.#plan = planCard();
			this.#append(this.#plan.$card);
			this.$foot.append(this.#plan.$bar);
		}
		this.#plan.show(steps);
		this.#place.follow();
		return this.#plan.$card;
	}

	/**
	 * A step of the agent, running.
	 * @returns {ToolCard}
	 */
	toolCard(call, tool) {
		const card = new ToolCard(call, tool);
		if (call.name === PLAN) return card;
		const $approved = this.#approved.get(call.id);
		this.#approved.delete(call.id);
		$approved?.replaceWith(card.$el);
		this.#group().add(card);
		this.#place.follow();
		return card;
	}

	/** @param {ToolCard} card */
	finishToolCard(card, result) {
		card.finish(result);
		// A checklist that could not be read is worth a look.
		if (card.call.name === PLAN && result.isError) this.#group().add(card);
		this.#steps?.refresh();
		this.#place.follow();
	}

	/** New output of a running command. */
	toolOutput(card, text) {
		card.output(text);
		this.#place.follow();
	}

	/**
	 * Shows an approval card and resolves with the user's decision.
	 * @param {object} call
	 * @param {object} tool
	 * @param {{signal?: AbortSignal, workspace?: object, danger?: string, site?: string, onShown?: (decide: (choice: string) => void) => void}} [options]
	 * onShown gets the way to answer from outside the chat
	 * @returns {Promise<"allow"|"always"|"deny">}
	 */
	async approval(call, tool, { onShown, ...options } = {}) {
		const { $el, decision, decide } = approvalCard(call, tool, options);
		this.#ask($el);
		onShown?.(decide);
		const answer = await decision;
		if (answer !== "deny") this.#approved.set(call.id, $el);
		return answer;
	}

	/** Asks for Android's "All files access". */
	storageAccess(workspace, signal) {
		const { $el, decision } = storageCard(workspace, signal);
		this.#ask($el);
		return decision;
	}

	/** @param {string} [name] who is asked */
	showThinking(name) {
		if (this.#waiting) return;
		this.#waiting = waitingLine(name);
		this.$el.append(this.#waiting.$el);
		this.#place.follow();
	}

	/** What the model does while it answers. */
	sayThinking(what) {
		this.#waiting?.say(what);
	}

	hideThinking() {
		this.#waiting?.stop();
		this.#waiting?.$el.remove();
		this.#waiting = null;
	}

	/** The task ended: its steps fold and its plan is only in the chat. */
	settle() {
		this.dropDraft();
		this.#endSteps();
		// Not under what the agent says between its steps.
		if (this.#answer) {
			const { $message, text } = this.#answer;
			const $buttons = messageButtons([["copy", "Copy", () => copyText(text)]]);
			if (this.onApply && text.includes("```")) {
				$buttons.append(this.#applyButton(this.#asked, text));
			}
			$message.append($buttons);
			this.#answer = null;
		}
		this.#plan?.$bar.remove();
		this.#plan = null;
		this.#place.follow();
	}

	#applyButton(question, text) {
		return (
			<button
				type="button"
				className="ai-apply"
				onclick={() => this.onApply(question, text)}
			>
				Apply with agent
			</button>
		);
	}

	#drawAnswer($message, text) {
		drawMessage($message, text);
		this.#answer = { $message, text };
	}

	/** A question must be seen, also by someone who reads further up. */
	#ask($card) {
		this.#group().append($card);
		this.#place.toEnd();
	}

	#group() {
		if (!this.#steps) {
			const steps = new StepGroup();
			this.#append(steps.$el);
			this.#steps = steps;
		}
		return this.#steps;
	}

	#endSteps() {
		this.#steps?.close();
		this.#steps = null;
	}

	#endDraft() {
		this.#draft?.drawing.stop();
		this.#draft = null;
	}

	#append($child) {
		this.#endSteps();
		if (this.#waiting) this.$el.insertBefore($child, this.#waiting.$el);
		else this.$el.append($child);
		this.#place.follow();
		return $child;
	}
}

function messageButtons(buttons) {
	const $buttons = <div className="ai-message-buttons"></div>;
	$buttons.append(...buttons.map((button) => messageButton(...button)));
	return $buttons;
}

function messageButton(icon, label, run) {
	return (
		<button
			type="button"
			className={`icon ${icon}`}
			title={label}
			aria-label={label}
			onclick={run}
		></button>
	);
}
