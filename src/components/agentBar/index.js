import "./style.scss";
import agentStatus from "ai/agentStatus";
import Sidebar from "components/sidebar";

/** A result goes by itself; the dot on the menu stays. */
const RESULT_STAYS = 8000;
const TITLES = {
	asking: "The agent needs your OK",
	done: "The agent is done",
	failed: "The agent stopped",
};

/**
 * Says what the agent needs or did while its chat is closed: a mark on the
 * menu button, and a bar over the editor for questions and results.
 * @param {HTMLElement} $main
 * @param {() => void} openChat
 */
export default function agentBar($main, openChat) {
	const $title = <strong></strong>;
	const $text = <span className="agent-bar-text"></span>;
	const $bar = (
		<div className="agent-bar" role="status" onclick={open}>
			<span className="icon kite-agent"></span>
			<div className="agent-bar-words">
				{$title}
				{$text}
			</div>
			<button type="button" className="agent-bar-open">
				Open
			</button>
			<button
				type="button"
				className="icon clearclose agent-bar-close"
				aria-label={strings.close}
				onclick={(event) => {
					event.stopPropagation();
					$bar.remove();
				}}
			></button>
		</div>
	);
	let timer = null;

	agentStatus.onChange(show);
	Sidebar.on("show", refresh);
	Sidebar.on("hide", refresh);
	document.addEventListener("visibilitychange", refresh);

	function refresh() {
		show(agentStatus.current);
	}

	function show({ state, text }) {
		clearTimeout(timer);
		const isSeen = isChatOpen();
		if (isSeen && !document.hidden && (state === "done" || state === "failed"))
			return agentStatus.seen();
		if (isSeen || state === "idle") delete document.body.dataset.agent;
		else document.body.dataset.agent = state;
		if (isSeen || !TITLES[state]) {
			$bar.remove();
			return;
		}
		$bar.dataset.state = state;
		$title.textContent = TITLES[state];
		$text.textContent = text;
		$main.append($bar);
		if (state !== "asking" && !document.hidden) {
			timer = setTimeout(() => $bar.remove(), RESULT_STAYS);
		}
	}

	function open() {
		$bar.remove();
		openChat();
	}
}

function isChatOpen() {
	const $chat = document.querySelector("#sidebar .ai-chat");
	return !!$chat?.getClientRects().length;
}
