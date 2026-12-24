import allFilesAccess from "lib/allFilesAccess";
import { truncate } from "./toolLabels";

/**
 * Asks for Android's "All files access" when a command of the agent needs it.
 * The answer comes by itself once the user is back from the setting.
 * @param {{name: string, terminalPath: string}} workspace
 * @param {AbortSignal} [signal]
 * @returns {{$el: HTMLElement, decision: Promise<"granted"|"later">}}
 */
export default function storageCard(workspace, signal) {
	const $label = <span className="approval-label">Android needs your OK</span>;
	const $text = (
		<p className="storage-text">
			“{truncate(workspace.name, 60)}” is in your phone's storage. Android lets
			commands work there only when “All files access” is on for Kite.
		</p>
	);
	const $actions = (
		<div className="approval-actions">
			<button type="button" className="deny" onclick={() => decide("later")}>
				Not now
			</button>
			<button type="button" className="allow" onclick={openSetting}>
				Open the setting
			</button>
		</div>
	);
	const $el = (
		<div className="tool-card approval storage">
			{$label}
			{$text}
			{$actions}
		</div>
	);
	let answer;
	const decision = new Promise((resolve) => {
		answer = resolve;
	});
	document.addEventListener("resume", check);
	signal?.addEventListener("abort", () => decide("later"), { once: true });
	return { $el, decision };

	function openSetting() {
		globalThis.system.requestStorageManager(
			() => {},
			() => {
				$text.textContent =
					"Kite could not open the setting. Open Android's settings › Apps › Kite › Permissions › Files, and allow all files.";
			},
		);
	}

	async function check() {
		const { state } = await allFilesAccess();
		if (state === "missing") {
			$label.textContent = "Still off";
			return;
		}
		decide("granted");
	}

	function decide(choice) {
		if (!answer) return;
		document.removeEventListener("resume", check);
		$actions.remove();
		$el.classList.add(choice === "granted" ? "approved" : "denied");
		$label.textContent =
			choice === "granted" ? "All files access is on" : "Not allowed";
		answer(choice);
		answer = null;
	}
}
