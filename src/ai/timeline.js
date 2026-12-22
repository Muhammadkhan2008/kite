import { activeView, copyText, insertAtCursor } from "builtins/editorUtils";
import DOMPurify from "dompurify";
import renderMarkdown from "./markdown";
import waitingLine from "./waitingLine";

const TOOL_LABELS = {
	list_files: ["folder-outline", "List"],
	read_file: ["document-text-outline", "Read"],
	write_file: ["document-add-outline", "Write"],
	edit_file: ["edit", "Edit"],
	delete_path: ["delete_outline", "Delete"],
	search_text: ["search", "Search"],
	run_command: ["terminal", "Run"],
	start_in_terminal: ["square-terminal", "Terminal"],
	open_file: ["launchopen_in_new", "Open"],
	get_editor_state: ["code", "Check editor"],
	start_server: ["play_arrow", "Server"],
	stop_server: ["power_settings_new", "Stop server"],
	list_servers: ["public", "Servers"],
	web_search: ["search", "Web search"],
	read_url: ["public", "Read page"],
	preview_page: ["remove_red_eyevisibility", "Preview"],
	update_plan: ["check_circle_outline", "Plan"],
};
/** How the names of tools of outside servers begin, see mcp/agentTool. */
const OUTSIDE = "mcp_";

/**
 * Renders the agent conversation: bubbles, tool cards and approval prompts.
 */
export default class Timeline {
	/** @type {HTMLElement} */
	$el;
	/** Approved approval cards, waiting to become their call's tool card. */
	#approved = new Map();
	#waiting = null;

	constructor() {
		this.$el = <div className="ai-messages scroll"></div>;
	}

	clear() {
		this.hideThinking();
		this.$el.textContent = "";
		this.#approved.clear();
	}

	get isEmpty() {
		return !this.$el.children.length || !!this.$el.querySelector(".ai-empty");
	}

	/**
	 * @param {string} text
	 * @param {string[]} [images] data URLs
	 */
	userBubble(text, images = []) {
		const $bubble = <div className="ai-message user">{text}</div>;
		$bubble.append(...images.map((url) => <img src={url} alt="Attached" />));
		return this.#append($bubble);
	}

	assistant(text = "") {
		const $message = <div className="ai-message assistant"></div>;
		if (text) this.render($message, text);
		return this.#append($message);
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

	/**
	 * The agent's checklist. One card per task, updated in place and moved
	 * to the bottom when it changes.
	 * @param {Array<{text: string, status: "todo"|"doing"|"done"}>} steps
	 */
	plan(steps) {
		this.$el.querySelector(".ai-plan")?.remove();
		const done = steps.filter((step) => step.status === "done").length;
		return this.#append(
			<div className="ai-plan">
				<div className="ai-plan-head">
					Plan · {done}/{steps.length}
				</div>
				{steps.map((step) => (
					<div className={`ai-plan-step ${step.status}`}>
						<span className="ai-plan-box" />
						<span>{step.text}</span>
					</div>
				))}
			</div>,
		);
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
		const $approved = this.#approved.get(call.id);
		if ($approved) {
			this.#approved.delete(call.id);
			return reuseApprovalCard($approved);
		}
		const $details = (
			<pre className="tool-details" hidden>
				{argumentPreview(call)}
			</pre>
		);
		const $card = (
			<div className="tool-card running">
				<div className="tool-head" onclick={() => toggleDetails($card)}>
					{toolHead(call, tool)}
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
	approval(call, tool, signal, workspace, danger = "") {
		const approved = this.#approved;
		const where =
			tool.place || workspace?.terminalPath || workspace?.name || "";
		return new Promise((resolve) => {
			const $label = (
				<span className="approval-label">Needs your approval</span>
			);
			const $actions = (
				<div className="approval-actions">
					<button type="button" className="deny" onclick={() => decide("deny")}>
						Deny
					</button>
					{!danger && (
						<button
							type="button"
							className="always"
							title="Allow this kind of action without asking, only in this project"
							onclick={() => decide("always")}
						>
							{workspace?.name ? `Always in ${workspace.name}` : "Always"}
						</button>
					)}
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
					<div className="tool-head">{toolHead(call, tool)}</div>
					{argumentPreview(call) && (
						<pre className="tool-details">{argumentPreview(call)}</pre>
					)}
					{danger && <p className="approval-danger">{danger}</p>}
					{where && call.name !== "start_in_terminal" && (
						<span className="approval-where">
							<span
								className={`icon ${tool.place ? "public" : "folder-outline"}`}
							></span>
							{truncate(where, 200)}
						</span>
					)}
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
				if (decision !== "deny") approved.set(call.id, $card);
				resolve(decision);
			}
		});
	}

	/** @param {string} [name] who is asked */
	showThinking(name) {
		if (this.#waiting) return;
		this.#waiting = waitingLine(name);
		this.$el.append(this.#waiting.$el);
		this.#scroll();
	}

	hideThinking() {
		this.#waiting?.stop();
		this.#waiting?.$el.remove();
		this.#waiting = null;
	}

	#append($child) {
		if (this.#waiting) this.$el.insertBefore($child, this.#waiting.$el);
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

/**
 * Turns an approved approval card into the running tool card for the same
 * call, so one call never shows up twice.
 */
function reuseApprovalCard($card) {
	$card.querySelector(".approval-label")?.remove();
	$card.className = "tool-card running";
	const $head = $card.querySelector(".tool-head");
	$head.append(<span className="tool-state"></span>);
	$head.onclick = () => toggleDetails($card);
	const $details =
		$card.querySelector(".tool-details") ||
		$card.appendChild(<pre className="tool-details"></pre>);
	$details.hidden = true;
	return $card;
}

function toggleDetails($card) {
	const $details = $card.querySelector(".tool-details");
	$details.hidden = !$details.hidden;
	$card.classList.toggle("open", !$details.hidden);
}

function toolHead(call, tool) {
	const args = call.args || {};
	const [icon, verb] = TOOL_LABELS[call.name] || [
		call.name.startsWith(OUTSIDE) ? "extension" : "code",
		call.name,
	];
	const target = call.name.startsWith(OUTSIDE)
		? ""
		: (args.path ?? args.command ?? args.query ?? "");
	const fallback = !TOOL_LABELS[call.name] && tool ? tool.title(args) : "";
	return [
		<span className={`icon ${icon}`}></span>,
		<span className="tool-verb">{fallback || verb}</span>,
		<span className="tool-target">{String(target)}</span>,
	];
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
	if (call.name === "start_server") {
		return args.kind === "static"
			? `Serve the project's files on 127.0.0.1:${args.port}`
			: `$ ${args.command}\nPort ${args.port} (127.0.0.1)`;
	}
	if (call.name.startsWith(OUTSIDE) && Object.keys(args).length) {
		return truncate(JSON.stringify(args, null, 1), 1500);
	}
	return "";
}

function truncate(text, max) {
	return text.length > max ? `${text.slice(0, max)}…` : text;
}
