/**
 * Lets the agent keep a short visible checklist for multi-step tasks. The
 * user sees it in the chat and it keeps the model on track.
 * @type {import("./tools").AgentTool}
 */
export default {
	name: "update_plan",
	description:
		"Show or update your plan as a checklist the user can see. Use it for tasks with 3 or more steps: write the plan first, then mark steps done as you go. Send the whole list each time.",
	risk: "read",
	parameters: {
		type: "object",
		properties: {
			steps: {
				type: "array",
				items: {
					type: "object",
					properties: {
						text: { type: "string" },
						status: { type: "string", enum: ["todo", "doing", "done"] },
					},
					required: ["text"],
				},
			},
		},
		required: ["steps"],
	},
	title: () => "Plan",
	async run(args, { events } = {}) {
		const steps = (Array.isArray(args.steps) ? args.steps : [])
			.slice(0, 20)
			.map((step) => ({
				// Some models, such as Gemini 2.5 Flash, send the bare texts.
				text: String(typeof step === "string" ? step : step?.text || "").slice(
					0,
					200,
				),
				status: ["todo", "doing", "done"].includes(step?.status)
					? step.status
					: "todo",
			}))
			.filter((step) => step.text);
		if (!steps.length) throw new Error("Give at least one step");
		events?.onPlan?.(steps);
		const done = steps.filter((step) => step.status === "done").length;
		return `Plan saved: ${done}/${steps.length} done.`;
	},
};
