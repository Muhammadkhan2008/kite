import planTool from "agent/planTool";
import { expect, it, vi } from "vitest";

it("shows the steps with how far each one is", async () => {
	const { steps, answer } = await plan([
		{ text: "Read", status: "done" },
		{ text: "Write" },
	]);
	expect(steps).toEqual([
		{ text: "Read", status: "done" },
		{ text: "Write", status: "todo" },
	]);
	expect(answer).toBe("Plan saved: 1/2 done.");
});

it("takes steps that are only a text, as Gemini 2.5 Flash sends them", async () => {
	const { steps } = await plan(["Create index.html", "Create app.js"]);
	expect(steps).toEqual([
		{ text: "Create index.html", status: "todo" },
		{ text: "Create app.js", status: "todo" },
	]);
});

it("says that a plan without a step is none", async () => {
	await expect(plan([{}, "", null])).rejects.toThrow("at least one step");
});

async function plan(list) {
	const onPlan = vi.fn();
	const answer = await planTool.run({ steps: list }, { events: { onPlan } });
	return { steps: onPlan.mock.calls[0][0], answer };
}
