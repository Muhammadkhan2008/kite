import { getTool } from "agent/tools";

/**
 * Shows a saved conversation as it looked while it ran.
 * @param {import("./timeline").default} timeline
 * @param {object[]} messages of the agent or of Ask
 * @param {(changesId: string) => HTMLElement|null} [changesOf] the review card
 * of a task
 */
export default function replay(timeline, messages, changesOf = () => null) {
	const cards = new Map();
	let task = "";
	timeline.clear();
	for (const message of messages) {
		if (message.role === "tool") message.results.forEach(finish);
		else if (message.role === "assistant") {
			if (message.content) timeline.assistant(message.content);
			message.toolCalls?.forEach(start);
		} else if (message.said) {
			timeline.said(message.prompt, message.images);
		} else if (!message.auto) {
			addChanges();
			task = message.changes;
			timeline.userBubble(message.prompt ?? message.content, message.images);
			timeline.sent(message);
		}
	}
	addChanges();
	timeline.settle();

	function start(call) {
		const tool = getTool(call.name);
		cards.set(call.id, timeline.toolCard(call, tool));
		if (call.name !== "update_plan") return;
		const events = { onPlan: (steps) => timeline.plan(steps) };
		tool.run(call.args || {}, { events }).catch(() => {});
	}

	function finish(result) {
		const card = cards.get(result.id);
		if (card) timeline.finishToolCard(card, result);
	}

	function addChanges() {
		const $changes = task && changesOf(task);
		if ($changes) timeline.custom($changes);
	}
}
