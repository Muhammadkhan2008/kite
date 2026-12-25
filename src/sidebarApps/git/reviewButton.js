import { openAgent } from "ai/chatPanel";

const TASK = [
	"Review my changes before I commit them. Start with get_changes and read the code around a change before you judge it.",
	"Look for real mistakes: wrong logic, forgotten cases, callers that no longer fit, leftovers of debugging, passwords or keys.",
	"Do not change any file. List what you found with file and line, the worst first, and how to fix it. When there is nothing, say so.",
].join("\n");

/**
 * The agent looks at the changes the way a colleague would.
 * @returns {HTMLButtonElement}
 */
export default function reviewButton() {
	return (
		<button type="button" className="sc-link" onclick={() => openAgent(TASK)}>
			Review with agent
		</button>
	);
}
