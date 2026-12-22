import "./chatList.scss";
import toast from "components/toast";
import confirm from "dialogs/confirm";
import actionStack from "lib/actionStack";
import Url from "utils/Url";
import chats from "./chats";

const ID = "ai-chats";
/** More chats than this get a filter. */
const FEW = 8;
const ICONS = { agent: "kite-agent", ask: "chat_bubble" };

/**
 * The saved chats, over the panel.
 * @param {object} options
 * @param {(chat: object) => boolean} options.onOpen false when it cannot now
 * @param {(ids: string[]) => boolean} options.onRemove false when it cannot now
 * @param {() => string[]} options.shown ids of the chats on screen
 */
export default function chatList({ onOpen, onRemove, shown }) {
	const $filter = (
		<input type="search" placeholder="Find a chat…" oninput={render} />
	);
	const $rows = <div className="ai-chats-rows scroll"></div>;
	const $removeAll = (
		<button
			type="button"
			className="ai-chats-clear"
			onclick={() => remove(list)}
		>
			Delete all
		</button>
	);
	const $el = (
		<div className="ai-chats" hidden>
			<div className="ai-chats-head">
				<h3>Chats</h3>
				{$removeAll}
				<span className="icon clearclose" title="Close" onclick={hide}></span>
			</div>
			{$filter}
			{$rows}
			<p className="ai-chats-note">Kept only on this phone.</p>
		</div>
	);
	let list = [];
	return { $el, toggle: () => ($el.hidden ? show() : hide()), hide };

	async function show() {
		$el.hidden = false;
		actionStack.push({ id: ID, action: hide });
		$filter.value = "";
		await refresh();
	}

	function hide() {
		$el.hidden = true;
		actionStack.remove(ID);
	}

	async function refresh() {
		list = await chats.list();
		$filter.hidden = list.length <= FEW;
		$removeAll.hidden = !list.length;
		render();
	}

	function render() {
		const words = $filter.value.trim().toLowerCase();
		const found = list.filter(({ title }) =>
			title.toLowerCase().includes(words),
		);
		$rows.replaceChildren(
			...(found.length
				? found.map(row)
				: [
						<p className="ai-chats-empty">
							{words ? "No chat has this in its title." : "No chats yet."}
						</p>,
					]),
		);
	}

	function row(chat) {
		const where = chat.project ? `${Url.basename(chat.project)} · ` : "";
		return (
			<div
				className={`ai-chats-row${shown().includes(chat.id) ? " open" : ""}`}
			>
				<button type="button" onclick={() => pick(chat.id)}>
					<span className={`icon ${ICONS[chat.mode]}`}></span>
					<span className="ai-chats-title">{chat.title}</span>
					<span className="ai-chats-when">{where + ago(chat.updated)}</span>
				</button>
				<span
					className="icon delete_outline"
					title={`Delete: ${chat.title}`}
					onclick={() => remove([chat])}
				></span>
			</div>
		);
	}

	async function pick(id) {
		const chat = await chats.read(id);
		if (!chat) {
			toast("This chat could not be read.");
			return;
		}
		if (onOpen(chat)) hide();
	}

	async function remove(gone) {
		const what = gone.length > 1 ? `all ${gone.length} chats` : gone[0].title;
		const sure = await confirm(
			"Delete chat",
			`Delete ${what}? Your files stay as they are.`,
		);
		if (!sure) return;
		const ids = gone.map(({ id }) => id);
		if (!onRemove(ids)) return;
		await chats.remove(ids);
		await refresh();
	}
}

function ago(time) {
	const minutes = Math.floor((Date.now() - time) / 60_000);
	if (minutes < 1) return "just now";
	if (minutes < 60) return `${minutes} min ago`;
	if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
	return new Date(time).toLocaleDateString();
}
