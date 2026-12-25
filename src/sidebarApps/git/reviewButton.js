import { REVIEW } from "agent/tasks";
import { openAgent } from "ai/chatPanel";

/**
 * The agent looks at the changes the way a colleague would.
 * @returns {HTMLButtonElement}
 */
export default function reviewButton() {
	return (
		<button type="button" className="sc-link" onclick={() => openAgent(REVIEW)}>
			Review with agent
		</button>
	);
}
