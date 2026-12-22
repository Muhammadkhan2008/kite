import { bad, body, json } from "./admin.js";
import { planOf } from "./settings.js";

const MAX_PLANS = 20;

/**
 * Plans: named sets of daily limits and models the team gives to users.
 * Nothing is sold here. The default plan (id "") is edited with the
 * settings and is what every user without a plan of their own gets.
 * @param {{store: any, settings: any, pool: any}} deps
 */
export default function adminPlans({ store, settings, pool }) {
	return [
		{ method: "GET", path: /^\/v1\/admin\/plans$/, need: "view", run: list },
		{ method: "POST", path: /^\/v1\/admin\/plans$/, need: "settings", run: save },
		{ method: "DELETE", path: /^\/v1\/admin\/plans\/([a-z0-9-]+)$/, need: "settings", run: remove },
	];

	async function list() {
		const [current, byPlan, models] = await Promise.all([
			settings.get(),
			store.usersByPlan(),
			pool.models(),
		]);
		return json({
			plans: [planOf({}, current), ...current.plans].map((plan) => ({
				...plan,
				users: byPlan[plan.id] || 0,
			})),
			models: models.map((model) => model.id),
		});
	}

	/** Adds a plan, or changes the one named by `id`. */
	async function save({ request, audit }) {
		const input = await body(request);
		const { plans } = await settings.get();
		const name = String(input.name || "").trim();
		if (!name) return bad("Give the plan a name.");
		for (const [key, label] of [
			["dailyRequests", "Requests per day"],
			["dailyTokens", "Tokens per day"],
			["maxOutputTokens", "Longest answer"],
		]) {
			const blank = input[key] === undefined || input[key] === null || input[key] === "";
			if (blank || !(Number(input[key]) >= 0)) return bad(`${label} must be a number, 0 or more.`);
		}
		const old = input.id ? plans.find((plan) => plan.id === input.id) : null;
		if (input.id && !old) return bad("There is no such plan.", 404);
		if (!old && plans.length >= MAX_PLANS) return bad(`At most ${MAX_PLANS} plans.`);
		if (plans.some((plan) => plan !== old && plan.name.toLowerCase() === name.toLowerCase())) {
			return bad(`There is a plan called ${name} already.`);
		}
		const id = old?.id || freeId(name, plans);
		const next = { ...input, id, name };
		const saved = await settings.save({
			plans: old ? plans.map((plan) => (plan === old ? next : plan)) : [...plans, next],
		});
		const plan = saved.plans.find((item) => item.id === id);
		await audit(old ? "plan.update" : "plan.add", id, {
			name: plan.name,
			requests: plan.dailyRequests,
			tokens: plan.dailyTokens,
			models: plan.models.join(", ") || "all",
		});
		return json({ plan });
	}

	/** Deletes a plan; its users go back to the default plan. */
	async function remove({ match, audit }) {
		const { plans } = await settings.get();
		const old = plans.find((plan) => plan.id === match[1]);
		if (!old) return bad("There is no such plan.", 404);
		await settings.save({ plans: plans.filter((plan) => plan !== old) });
		const moved = await store.leavePlan(old.id);
		await audit("plan.delete", old.id, { name: old.name, movedUsers: moved });
		return json({ ok: true, moved });
	}
}

/** A short id from the name that no other plan has. */
function freeId(name, plans) {
	const base =
		name
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-+|-+$/g, "")
			.slice(0, 24)
			.replace(/-+$/, "") || "plan";
	let id = base;
	for (let n = 2; plans.some((plan) => plan.id === id); n++) id = `${base}-${n}`;
	return id;
}
