import { argumentPreview, toolHead, truncate } from "./toolLabels";

/**
 * Asks the user about one step.
 * @param {object} call
 * @param {object} tool
 * @param {{signal?: AbortSignal, workspace?: object, danger?: string, site?: string}} options
 * `site` is set for a web address that the model put together itself
 * @returns {{
 *   $el: HTMLElement,
 *   decision: Promise<"allow"|"always"|"deny">,
 *   decide: (choice: "allow"|"always"|"deny") => void,
 * }}
 */
export default function approvalCard(
	call,
	tool,
	{ signal, workspace, danger, site },
) {
	const where = site ? "" : tool.place || placeOf(workspace);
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
					title={
						site
							? "Open pages of this site without asking, only in this project"
							: "Allow this kind of action without asking, only in this project"
					}
					onclick={() => decide("always")}
				>
					{alwaysFor(site, workspace)}
				</button>
			)}
			<button type="button" className="allow" onclick={() => decide("allow")}>
				Allow
			</button>
		</div>
	);
	const preview = site ? String(call.args.url) : argumentPreview(call);
	const $el = (
		<div className="tool-card approval">
			{$label}
			<div className="tool-head">{toolHead(call, tool)}</div>
			{preview && <pre className="tool-details">{preview}</pre>}
			{danger && <p className="approval-danger">{danger}</p>}
			{site && (
				<p className="approval-note">
					{
						"The agent put this address together itself: it is not from you, a search or a page it read. Allow it only when nothing private is in it, such as a key."
					}
				</p>
			)}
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

function alwaysFor(site, workspace) {
	if (site) return `Always for ${site}`;
	return workspace?.name ? `Always in ${workspace.name}` : "Always";
}

function placeOf({ vm, terminalPath, name } = {}) {
	return vm ? `${vm.name}: ${vm.folder}` : terminalPath || name || "";
}
