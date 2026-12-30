import openFile from "lib/openFile";
import agentStatus from "./agentStatus";
import changesCard from "./changesCard";
import { WAKING } from "./cloudWake";
import aiConfig from "./config";
import draftWords from "./draftWords";
import { isCommand, toolText } from "./toolLabels";

/**
 * Connects a running agent task to the chat timeline: cards for tool calls,
 * approval prompts that name the project, and notices.
 * @param {import("./timeline").default} timeline
 * @param {AbortSignal} signal
 * @param {{note: (text: string) => void}} [agent] hears what the user did
 * with its edits
 * @param {{save: () => void, close: () => void}} [chat] keeps the conversation
 */
export function agentEvents(timeline, signal, agent, chat) {
	const cards = new Map();
	/** When the model started to think, in this step. */
	let thinkingSince = 0;
	return {
		onSent: (message) => timeline.sent(message),
		onSaid: ({ prompt, images }) => timeline.said(prompt, images),
		onSkills(names) {
			timeline.notice(
				`Skills for this task: ${names.join(", ").replace(/-/g, " ")}`,
			);
		},
		onRules(files) {
			timeline.notice(
				`Following the project's rules: ${files.map(({ path }) => path).join(", ")}`,
				false,
				{
					label: "Open",
					run: () =>
						files.forEach(({ url }) => openFile(url, { render: true })),
				},
			);
		},
		onOutsideNews(server, news) {
			timeline.notice(`${server} (outside tools): ${news}`, false, {
				label: "Settings",
				run: () => acode.exec("open", "outside-tools"),
			});
		},
		onStep() {
			chat?.save();
			thinkingSince = 0;
			agentStatus.work("Thinking");
			timeline.showThinking(aiConfig.providerName());
		},
		onDraft(draft) {
			if (draft.thought) thinkingSince ||= Date.now();
			timeline.sayThinking(draftWords(draft));
			if (draft.text) timeline.draft(draft.text);
		},
		onUsage: (usage) => timeline.spent(usage),
		onText(reply, thought) {
			timeline.hideThinking();
			if (thought && thinkingSince) {
				timeline.thought(thought, Date.now() - thinkingSince);
			}
			if (reply) timeline.assistantDone(reply);
			else timeline.dropDraft();
		},
		onToolStart(call, tool, skip) {
			chat?.save();
			timeline.hideThinking();
			timeline.dropDraft();
			agentStatus.work(toolText(call, tool));
			const card = timeline.toolCard(call, tool);
			card.start(isCommand(call) ? skip : undefined);
			cards.set(call.id, card);
		},
		onToolOutput(call, text) {
			const card = cards.get(call.id);
			if (card) timeline.toolOutput(card, text);
		},
		onToolEnd(call, result) {
			chat?.save();
			const card = cards.get(call.id) || timeline.toolCard(call, null);
			timeline.finishToolCard(card, result);
		},
		onApproval(call, tool, workspace, { danger, site }) {
			timeline.hideThinking();
			return timeline.approval(call, tool, {
				signal,
				workspace,
				danger,
				site,
				// What can do harm is only answered where all of it is seen.
				onShown: (decide) =>
					agentStatus.ask(
						toolText(call, tool),
						danger || site ? ["deny"] : ["deny", "allow"],
						decide,
					),
			});
		},
		onStorageAccess(workspace) {
			timeline.hideThinking();
			agentStatus.ask("Android's access to the phone's files");
			return timeline.storageAccess(workspace, signal);
		},
		onPlan(steps) {
			timeline.plan(steps);
		},
		onRetry(attempt, reason) {
			timeline.dropDraft();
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
				changesCard(
					changes,
					workspace,
					(text) => agent?.note(text),
					() => chat?.save(),
				),
			);
		},
		onProjectChange(workspace) {
			chat?.close();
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
