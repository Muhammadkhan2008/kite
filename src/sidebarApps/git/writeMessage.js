import { failureText } from "ai/agentEvents";
import { editRefusal } from "ai/askForEdit";
import commitMessage from "ai/commitMessage";
import { openAiSettings } from "ai/composer";
import toast from "components/toast";

const LABEL = "Write the message with AI";

/**
 * The button that writes the commit message from the changes. A second tap
 * stops it; what the user had typed is then back.
 * @param {HTMLTextAreaElement} $message
 * @param {() => object} getState the repository the user is looking at
 * @param {() => void} onChange it starts or ends
 * @returns {HTMLButtonElement}
 */
export default function writeMessage($message, getState, onChange) {
	/** @type {AbortController|null} */
	let controller = null;
	const $button = (
		<button
			type="button"
			onclick={() => (controller ? controller.abort() : write())}
		></button>
	);
	show(false);
	return $button;

	async function write() {
		const refusal = editRefusal("");
		if (refusal) {
			toast(refusal);
			openAiSettings();
			return;
		}
		const typed = $message.value;
		controller = new AbortController();
		const { signal } = controller;
		show(true);
		try {
			$message.value = await commitMessage(
				getState(),
				typed.trim(),
				signal,
				(text) => {
					$message.value = text;
					$message.scrollTop = $message.scrollHeight;
				},
			);
		} catch (error) {
			$message.value = typed;
			if (!signal.aborted) toast(failureText(error), 5000);
		} finally {
			controller = null;
			show(false);
		}
	}

	function show(isWriting) {
		$message.readOnly = isWriting;
		$button.className = `sc-write icon ${isWriting ? "stop" : "kite-agent"}`;
		$button.title = isWriting ? "Stop" : LABEL;
		$button.setAttribute("aria-label", $button.title);
		onChange();
	}
}
