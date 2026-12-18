import { activeView, copyText, insertAtCursor } from "builtins/editorUtils";
import DOMPurify from "dompurify";
import renderMarkdown from "./markdown";

const TOOL_ICONS = {
	list_files: "folder_open",
	read_file: "document-text-outline",
	write_file: "document-add-outline",
	edit_file: "edit",
	delete_path: "delete_outline",
	search_text: "search",
	run_command: "terminal",
	start_in_terminal: "square-terminal",
	open_file: "launchopen_in_new",
	get_editor_state: "code",
};

/**
 * Renders the agent conversation: bubbles, tool cards and approval prompts.
 */
export default class Timeline {
	/** @type {HTMLElement} */
	$el;

	constructor() {
		this.$el = <div className="ai-messages scroll"></div>;
	}

	clear() {
		this.$el.textContent = "";
	}

	get isEmpty() {
		return !this.$el.children.length || !!this.$el.querySelector(".ai-empty");
	}

	userBubble(text) {
		return this.#append(<div className="ai-message user">{text}</div>);
	}

	assistant(text = "") {
		const $message = <div className="ai-message assistant"></div>;
		if (text) this.render($message, text);
		return this.#append($message);
	}

	notice(text, isError) {
		return this.#append(
			<div className={`ai-notice${isError ? " error" : ""}`}>{text}</div>,
		);
	}

	custom($el) {
		return this.#append($el);
	}

	render($message, text) {
		$message.textContent = "";
		for (const part of renderMarkdown(text)) {
			$message.append(
				part.type === "html" ? (
					<div
						className="ai-text"
						innerHTML={DOMPurify.sanitize(part.html)}
					></div>
				) : (
					codeBlock(part)
				),
			);
		}
		this.#scroll();
	}

	toolCard(call, tool) {
		const $details = (
			<pre className="tool-details" hidden>
				{argumentPreview(call)}
			</pre>
		);
		const $card = (
			<div className="tool-card running">
				<div
					className="tool-head"
					onclick={() => {
						$details.hidden = !$details.hidden;
						$card.classList.toggle("open", !$details.hidden);
					}}
				>
					<span className={`icon ${TOOL_ICONS[call.name] || "code"}`}></span>
					<span className="tool-title">
						{tool ? tool.title(call.args || {}) : call.name}
					</span>
					<span className="tool-state"></span>
				</div>
				{$details}
			</div>
		);
		return this.#append($card);
	}

	finishToolCard($card, result) {
		$card.classList.remove("running");
		$card.classList.add(result.isError ? "error" : "ok");
		const $details = $card.querySelector(".tool-details");
		const before = $details.textContent;
		$details.textContent = before
			? `${before}\n\n── result ──\n${result.content}`
			: result.content;
		if (result.isError) {
			$details.hidden = false;
			$card.classList.add("open");
		}
	}

	/**
	 * Shows an approval card and resolves with the user's decision.
	 * @returns {Promise<"allow"|"always"|"deny">}
	 */
	approval(call, tool, signal) {
		return new Promise((resolve) => {
			const $label = <span className="approval-label">Agent wants to:</span>;
			const $actions = (
				<div className="approval-actions">
					<button type="button" className="deny" onclick={() => decide("deny")}>
						Deny
					</button>
					<button
						type="button"
						className="always"
						onclick={() => decide("always")}
					>
						Always
					</button>
					<button
						type="button"
						className="allow"
						onclick={() => decide("allow")}
					>
						Allow
					</button>
				</div>
			);
			const $card = (
				<div className="tool-card approval">
					{$label}
					<div className="tool-head">
						<span className={`icon ${TOOL_ICONS[call.name] || "code"}`}></span>
						<span className="tool-title">{tool.title(call.args || {})}</span>
					</div>
					<pre className="tool-details">{argumentPreview(call)}</pre>
					{$actions}
				</div>
			);
			this.#append($card);
			signal?.addEventListener("abort", () => decide("deny"), { once: true });

			function decide(decision) {
				if (!$actions.isConnected) return;
				$actions.remove();
				$card.classList.add(decision === "deny" ? "denied" : "approved");
				$label.textContent = decision === "deny" ? "Declined" : "Approved";
				resolve(decision);
			}
		});
	}

	showThinking() {
		if (this.$el.querySelector(".ai-thinking")) return;
		this.$el.append(
			<div className="ai-thinking">
				<i></i>
				<i></i>
				<i></i>
			</div>,
		);
		this.#scroll();
	}

	hideThinking() {
		this.$el.querySelector(".ai-thinking")?.remove();
	}

	#append($child) {
		const $thinking = this.$el.querySelector(".ai-thinking");
		if ($thinking) this.$el.insertBefore($child, $thinking);
		else this.$el.append($child);
		this.#scroll();
		return $child;
	}

	#scroll() {
		this.$el.scrollTop = this.$el.scrollHeight;
		requestAnimationFrame(() => {
			this.$el.scrollTop = this.$el.scrollHeight;
		});
	}
}

function codeBlock({ lang, code }) {
	return (
		<div className="ai-code">
			<div className="ai-code-bar">
				<span>{lang || "code"}</span>
				<span className="icon copy" onclick={() => copyText(code)}></span>
				<span
					className="icon add"
					title="Insert at cursor"
					onclick={() => {
						const view = activeView();
						if (view) insertAtCursor(view, code);
					}}
				></span>
			</div>
			<pre>{code}</pre>
		</div>
	);
}

function argumentPreview(call) {
	const args = call.args || {};
	if (call.name === "write_file") return truncate(args.content || "", 1500);
	if (call.name === "edit_file") {
		return `- ${truncate(args.old_text || "", 600)}\n+ ${truncate(args.new_text || "", 600)}`;
	}
	if (call.name === "run_command" || call.name === "start_in_terminal") {
		return `$ ${args.command}`;
	}
	return "";
}

function truncate(text, max) {
	return text.length > max ? `${text.slice(0, max)}…` : text;
}
