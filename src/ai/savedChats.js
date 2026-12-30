import { goTo } from "agent/agentWorkspace";
import { projectFolder, setProject } from "agent/workspace";
import toast from "components/toast";
import alsoKeep from "lib/keepState";
import openFolder, { addedFolder } from "lib/openFolder";
import { getSftpProfileId } from "lib/sftpProfileUrl";
import Url from "utils/Url";
import vms from "vm/vms";
import changesCard from "./changesCard";
import chatList from "./chatList";
import filesGoBack from "./goBack";
import OpenChat from "./openChat";
import replay from "./replay";

/**
 * Keeps the panel's chats on the phone: the two on screen come back after a
 * restart, the others wait in the list.
 * @param {object} panel
 * @param {import("agent/agent").default} panel.agent
 * @param {object[]} panel.askHistory
 * @param {Record<"agent"|"ask", import("./timeline").default>} panel.timelines
 * @param {() => boolean} panel.isBusy true while a task needs its own chat
 * @param {(mode: string) => void} panel.onShow
 * @param {() => void} panel.onEmpty
 * @param {() => void} panel.onContinue
 * @param {() => void} panel.onPlan the agent's chat ends with a plan
 * @param {(text: string, images?: string[]) => void} panel.onQuestion one that
 * got no answer
 * @param {(text: string, images?: string[]) => void} panel.onEdit one to change
 */
export default function savedChats(panel) {
	const { agent, askHistory, timelines } = panel;
	const chats = {
		agent: new OpenChat("agent", () => agent.state),
		ask: new OpenChat("ask", () => ({ messages: askHistory })),
	};
	const all = Object.entries(chats);
	const list = chatList({
		onOpen,
		onRemove,
		shown: () => all.map(([, chat]) => chat.id),
	});
	for (const [mode] of all) {
		timelines[mode].onEdit = (message) => goBack(mode, message);
	}
	alsoKeep(() => Promise.all(all.map(([, chat]) => chat.flushWaiting())));
	return { chats, list, restore, close };

	async function restore() {
		for (const [mode, chat] of all) {
			const saved = await chat.read();
			if (saved?.messages?.length) show(mode, saved);
		}
	}

	/** Leaves the chat in the list and starts an empty one. */
	function close(mode) {
		chats[mode].close();
		if (mode === "agent") agent.reset();
		else askHistory.length = 0;
		timelines[mode].clear();
		panel.onEmpty();
	}

	/**
	 * Back to before this message, to change it and send it again. The chat as
	 * it was stays in the list.
	 */
	async function goBack(mode, message) {
		if (panel.isBusy()) return;
		const isAgent = mode === "agent";
		const messages = isAgent ? agent.messages : askHistory;
		// The conversation started anew since then: only the text can come back.
		if (messages.includes(message)) {
			const later = isAgent ? agent.changesSince(message) : [];
			const files = await filesGoBack(later, agent.project);
			if (!files) return;
			const before = isAgent
				? agent.stateBefore(message)
				: { messages: askHistory.slice(0, askHistory.indexOf(message)) };
			close(mode);
			if (before.messages.length) show(mode, before);
			if (files === "kept") {
				agent.note("the files still hold your changes of a later attempt.");
			}
		}
		panel.onEdit(message.prompt ?? message.content, message.images);
	}

	function onOpen(saved) {
		if (panel.isBusy()) return false;
		const { id, mode } = saved;
		if (chats[mode].id !== id) {
			chats[mode].close();
			chats[mode].use(id);
			show(mode, saved);
		}
		panel.onShow(mode);
		if (mode === "agent") useProjectOf(saved);
		return true;
	}

	function onRemove(ids) {
		if (panel.isBusy()) return false;
		for (const [mode, chat] of all) if (ids.includes(chat.id)) close(mode);
		return true;
	}

	function show(mode, saved) {
		if (mode === "ask") showAsk(saved.messages);
		else showAgent(saved);
		panel.onEmpty();
	}

	function showAsk(messages) {
		const history = [...messages];
		if (history.at(-1).role === "user") {
			const { prompt, images } = history.pop();
			panel.onQuestion(prompt, images);
		}
		askHistory.splice(0, askHistory.length, ...history);
		replay(timelines.ask, history);
	}

	function showAgent(saved) {
		agent.restore(saved);
		replay(timelines.agent, agent.messages, (task) => {
			const changes = agent.changeSets.find(({ id }) => id === task);
			if (!changes?.files.length) return null;
			return changesCard(
				changes,
				{ url: agent.project },
				(text) => agent.note(text),
				() => chats.agent.save(),
			);
		});
		if (agent.messages.at(-1)?.isPlan) panel.onPlan();
		if (!agent.canResume) return;
		timelines.agent.notice(
			"This task did not end. Its finished steps are kept.",
			false,
			{ label: "Continue", run: panel.onContinue },
		);
	}

	/** The agent works in the project of its chat, never in another one. */
	function useProjectOf({ project }) {
		if (vms.get(getSftpProfileId(project)) || vms.active()) {
			goTo(project);
			const vm = vms.active();
			if (vm) toast(`Cloud: ${vm.name}`);
			if (vm) return;
		}
		if (trimmed(projectFolder()?.url) === project) return;
		const open = addedFolder.find(({ url }) => trimmed(url) === project);
		const name = open?.title || Url.basename(project);
		if (open || name === "public") {
			setProject(open ? project : "public");
			toast(`Project: ${name}`);
			return;
		}
		timelines.agent.notice(
			`This chat is about "${name}", which is not open.`,
			false,
			{
				label: `Open ${name}`,
				async run() {
					await openFolder(project, { name });
					setProject(project);
				},
			},
		);
	}
}

function trimmed(url) {
	return String(url || "").replace(/\/+$/, "");
}
