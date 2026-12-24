/**
 * Something the user says while the agent works. It waits above the message
 * box until the agent reads it, after its running step.
 * @param {import("agent/agent").default} agent
 * @param {import("./timeline").default} timeline
 * @param {string} prompt
 * @param {string[]} images data URLs
 * @param {(prompt: string, images: string[]) => void} giveBack for what the
 * user takes back and what the agent did not come to read
 */
export default function sayMore(agent, timeline, prompt, images, giveBack) {
	const words = { prompt, images, onRead: () => $words.remove(), onLeft };
	const $words = (
		<div className="ai-words">
			<span className="icon historyrestore"></span>
			<div>
				<div className="ai-words-text">{prompt}</div>
				<small>Read after this step</small>
			</div>
			<button
				type="button"
				className="icon clearclose"
				aria-label="Take back"
				title="Take back"
				onclick={() => {
					agent.said.splice(agent.said.indexOf(words), 1);
					onLeft();
				}}
			></button>
		</div>
	);
	agent.said.push(words);
	timeline.$foot.append($words);

	function onLeft() {
		$words.remove();
		giveBack(prompt, images);
	}
}
