import { argumentPreview, toolHead, truncate } from "./toolLabels";

/**
 * Asks the user about one step.
 * @param {object} call
 * @param {object} tool
 * @param {{signal?: AbortSignal, workspace?: object, danger?: string}} options
 * @returns {{
 *   $el: HTMLElement,
 *   decision: Promise<"allow"|"always"|"deny">,
 *   decide: (choice: "allow"|"always"|"deny") => void,
 * }}
 */
export default function approvalCard(
	call,
	tool,
	{ signal, workspace, danger },
) {
	const where = tool.place || workspace?.terminalPath || workspace?.name || "";
	const $label = <span className="approval-label">Needs your approval</span>;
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
			<button type="button" className="allow" onclick={() => decide("allow")}>
				Allow
			</button>
		</div>
	);
	const preview = argumentPreview(call);
	const $el = (
		<div className="tool-card approval">
			{$label}
			<div className="tool-head">{toolHead(call, tool)}</div>
			{preview && <pre className="tool-details">{preview}</pre>}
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
	let answer;
	let isDecided = false;
	const decision = new Promise((resolve) => {
		answer = resolve;
	});
	signal?.addEventListener("abort", () => decide("deny"), { once: true });
	return { $el, decision, decide };

	function decide(choice) {
		if (isDecided) return;
		isDecided = true;
		$actions.remove();
		$el.classList.add(choice === "deny" ? "denied" : "approved");
		$label.textContent = choice === "deny" ? "Declined" : "Approved";
		answer(choice);
	}
}
