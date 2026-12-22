import changesCard from "./changesCard";
import { WAKING } from "./cloudWake";
import aiConfig from "./config";

/**
 * Connects a running agent task to the chat timeline: cards for tool calls,
 * approval prompts that name the project, and notices.
 * @param {import("./timeline").default} timeline
 * @param {AbortSignal} signal
 * @param {{note: (text: string) => void}} [agent] hears what the user did
 * with its edits
 */
export function agentEvents(timeline, signal, agent) {
	const cards = new Map();
	return {
		onStep: () => timeline.showThinking(aiConfig.activeProvider()?.name),
		onText(reply) {
			timeline.hideThinking();
			timeline.assistant(reply);
		},
		onToolStart(call, tool) {
			timeline.hideThinking();
			cards.set(call.id, timeline.toolCard(call, tool));
		},
		onToolEnd(call, result) {
			const $card = cards.get(call.id) || timeline.toolCard(call, null);
			timeline.finishToolCard($card, result);
		},
		onApproval(call, tool, workspace, danger) {
			timeline.hideThinking();
			return timeline.approval(call, tool, signal, workspace, danger);
		},
		onPlan(steps) {
			timeline.plan(steps);
		},
		onRetry(attempt, reason) {
			if (reason === WAKING) {
				timeline.notice(reason, false);
				return;
			}
			timeline.notice(
				`Model request failed (${reason}). Retrying automatically (${attempt + 1}/4)…`,
				false,
			);
		},
		onChanges(changes, workspace) {
			timeline.hideThinking();
			// A resumed task updates its card instead of adding a second one.
			timeline.$el.querySelector(`[data-changes="${changes.id}"]`)?.remove();
			timeline.custom(
				changesCard(changes, workspace, (text) => agent?.note(text)),
			);
		},
		onProjectChange(workspace) {
			timeline.notice(
				`Project is now "${workspace.name}". Started a new conversation and cleared "Always" approvals.`,
				false,
			);
		},
	};
}

/** Says which step failed, without echoing anything secret. */
export function failureText(error) {
	const message = error?.message || String(error);
	// Kite Cloud's own words already say what happened and what to do.
	if (error?.code?.startsWith?.("kite_")) return message;
	if (
		/failed to fetch|network|upstream|50[234]|timed? ?out|overloaded/i.test(
			message,
		)
	) {
		return `The model request failed: ${message}. Your files and finished steps are kept.`;
	}
	return message;
}
