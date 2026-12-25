import aiConfig from "ai/config";

/** What the user says with the Build button. */
export const BUILD = "The plan is good. Build it now.";

export const PLAN_ONLY = `PLAN ONLY: the user wants to see a plan before anything changes. Until they agree you can only read; this comes before what is said above about acting, changing files and running commands.
Read what you need to be sure, then answer with the plan: which files you will change or create and what in them, in which order, and how you will check that it works. Name what the user has to decide, with what you suggest. Keep it short enough for a phone, and leave the full code out. If the message is only a question, just answer it.
The user then taps "Build it", or tells you what to change in the plan.`;

export const NOT_YET =
	"Not run: the user wants to see a plan first, so for now you can only read. Do not try it another way. Finish the plan and answer with it.";

export function isPlanning() {
	return aiConfig.value.permissionMode === "plan";
}
