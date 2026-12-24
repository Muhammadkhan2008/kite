/**
 * The agent's checklist: a card in the chat, and one line above the message
 * box while the task runs, so the progress stays in view.
 */
export default function planCard() {
	const $card = <div className="ai-plan"></div>;
	const $bar = (
		<button
			type="button"
			className="ai-plan-bar"
			onclick={() => $card.scrollIntoView({ block: "center" })}
		></button>
	);
	return { $card, $bar, show };

	/** @param {Array<{text: string, status: "todo"|"doing"|"done"}>} steps */
	function show(steps) {
		const done = steps.filter((step) => step.status === "done").length;
		const now =
			steps.find((step) => step.status === "doing") ||
			steps.find((step) => step.status === "todo");
		$card.replaceChildren(
			<div className="ai-plan-head">
				Plan · {done}/{steps.length}
			</div>,
			...steps.map((step) => (
				<div className={`ai-plan-step ${step.status}`}>
					<span className="ai-plan-box" />
					<span>{step.text}</span>
				</div>
			)),
		);
		$bar.replaceChildren(
			<span className="count">
				{done}/{steps.length}
			</span>,
			<span className="now">{now?.text || "All steps done"}</span>,
		);
	}
}
