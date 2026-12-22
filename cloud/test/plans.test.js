import { beforeEach, describe, expect, it } from "vitest";
import backends from "./backends.js";
import { ask, setup } from "./harness.js";

const VIEWER = "user_viewerAAA0001";
const PRO = { name: "Pro", dailyRequests: 2, dailyTokens: 9000, maxOutputTokens: 1000, models: ["smart"], note: "For friends" };

describe.each(backends())("Kite Cloud plans and users on %s", (name, make, empty) => {
	beforeEach(empty);

	async function start(behaviour) {
		const kite = await setup(behaviour, {}, make());
		await kite.addProvider({ name: "A", baseUrl: "https://a.example/v1", key: "k-a", models: "fast, smart" });
		return { ...kite, amy: await kite.user("user_amy") };
	}

	it("gives a user a plan: its limits, models and answer length hold", async () => {
		let asked;
		const { call, owner, amy } = await start({
			"a.example": (body) => {
				asked = body;
				return Response.json({ choices: [{ message: { content: "ok" } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
			},
		});
		const { plan } = (await call("POST", "/v1/admin/plans", PRO, owner)).data;
		expect(plan).toMatchObject({ id: "pro", ...PRO });
		expect((await call("GET", "/v1/me", null, amy)).data.plan.name).toBe("Free");
		await call("POST", "/v1/admin/users/clerk-user_amy/plan", { plan: "pro" }, owner);

		const me = (await call("GET", "/v1/me", null, amy)).data;
		expect(me.plan).toMatchObject({ name: "Pro", note: "For friends", dailyRequests: 2 });
		expect(me.usage).toMatchObject({ limitRequests: 2, limitTokens: 9000 });
		expect(me.models.map((model) => model.id)).toEqual(["smart"]);
		expect(me.model).toBe("smart");

		const refused = await call("POST", "/v1/chat/completions", ask("fast"), amy);
		expect(refused.status).toBe(403);
		expect(refused.data.error.code).toBe("kite_plan");
		expect((await call("POST", "/v1/chat/completions", { ...ask("smart"), max_tokens: 5000 }, amy)).status).toBe(200);
		expect(asked.max_tokens).toBe(1000);
		// No model named: the plan's own first model answers, not one it lacks.
		const { model, ...unnamed } = ask("smart");
		expect((await call("POST", "/v1/chat/completions", unnamed, amy)).status).toBe(200);
		expect((await call("POST", "/v1/chat/completions", ask("smart"), amy)).status).toBe(429);

		// The user's own limit still wins over the plan's.
		await call("POST", "/v1/admin/users/clerk-user_amy/limits", { dailyRequests: 5 }, owner);
		expect((await call("POST", "/v1/chat/completions", ask("smart"), amy)).status).toBe(200);
	});

	it("changes and deletes plans, moving their users to the default plan", async () => {
		const { call, owner, amy, store } = await start();
		await call("POST", "/v1/admin/plans", PRO, owner);
		await call("POST", "/v1/admin/users/clerk-user_amy/plan", { plan: "pro" }, owner);
		const again = await call("POST", "/v1/admin/plans", { ...PRO, name: "PRO" }, owner);
		expect(again.status).toBe(400);
		await call("POST", "/v1/admin/plans", { ...PRO, id: "pro", name: "Pro+", dailyRequests: 9 }, owner);
		expect((await call("GET", "/v1/me", null, amy)).data.plan).toMatchObject({ name: "Pro+", dailyRequests: 9 });
		for (const bad of [{ ...PRO, name: "" }, { ...PRO, name: "X", dailyRequests: "" }, { ...PRO, name: "X", dailyTokens: "many" }, { ...PRO, name: "X", dailyTokens: -1 }]) {
			expect((await call("POST", "/v1/admin/plans", bad, owner)).status).toBe(400);
		}
		const listed = (await call("GET", "/v1/admin/plans", null, owner)).data;
		expect(listed.plans.map(({ id, users }) => [id, users])).toEqual([["", 0], ["pro", 1]]);
		expect(listed.models).toEqual(["fast", "smart"]);

		const gone = await call("DELETE", "/v1/admin/plans/pro", null, owner);
		expect(gone.data.moved).toBe(1);
		expect((await store.getUser("clerk-user_amy")).plan).toBe("");
		expect((await call("GET", "/v1/me", null, amy)).data.plan.name).toBe("Free");
		expect((await call("POST", "/v1/admin/users/clerk-user_amy/plan", { plan: "pro" }, owner)).status).toBe(400);
	});

	it("keeps plans when the settings form is saved, and viewers cannot change them", async () => {
		const { call, owner, clerkToken } = await start();
		await call("POST", "/v1/admin/plans", PRO, owner);
		await call("POST", "/v1/admin/settings", { planName: "Basic", dailyRequests: 10 }, owner);
		const plans = (await call("GET", "/v1/admin/plans", null, owner)).data.plans;
		expect(plans.map((plan) => plan.name)).toEqual(["Basic", "Pro"]);

		await call("POST", "/v1/admin/team", { userId: VIEWER, role: "viewer", name: "V" }, owner);
		const viewer = await clerkToken(VIEWER);
		expect((await call("GET", "/v1/admin/plans", null, viewer)).status).toBe(200);
		expect((await call("POST", "/v1/admin/plans", { ...PRO, name: "Mine" }, viewer)).status).toBe(403);
		expect((await call("DELETE", "/v1/admin/plans/pro", null, viewer)).status).toBe(403);
		expect((await call("POST", "/v1/admin/users/clerk-user_amy/plan", { plan: "pro" }, viewer)).status).toBe(403);
		const outsider = await clerkToken("user_amy");
		expect((await call("GET", "/v1/admin/plans", null, outsider)).status).toBe(403);
	});

	it("filters and sorts users", async () => {
		const { call, owner, user, amy, tick } = await start();
		const ben = await user("user_ben");
		await user("user_cat");
		await call("POST", "/v1/admin/plans", PRO, owner);
		await call("POST", "/v1/admin/users/clerk-user_ben/plan", { plan: "pro" }, owner);
		await call("POST", "/v1/admin/users/clerk-user_cat/block", {}, owner);
		await call("POST", "/v1/admin/users/clerk-user_amy/limits", { dailyRequests: 3 }, owner);
		await call("POST", "/v1/chat/completions", ask("smart"), ben);
		tick(1000);
		await call("POST", "/v1/chat/completions", ask("fast"), amy);
		const ids = async (query) =>
			(await call("GET", `/v1/admin/users?${query}`, null, owner)).data.users.map((row) => row.id.slice(11)).sort();
		expect(await ids("")).toEqual(["amy", "ben", "cat"]);
		expect(await ids("filter=blocked")).toEqual(["cat"]);
		expect(await ids("filter=limits")).toEqual(["amy"]);
		expect(await ids("filter=active")).toEqual(["amy", "ben"]);
		expect(await ids("plan=pro")).toEqual(["ben"]);
		expect(await ids("plan=")).toEqual(["amy", "cat"]);
		expect(await ids("plan=&filter=blocked")).toEqual(["cat"]);
		// Wildcards in a search are plain characters.
		expect(await ids("q=%25")).toEqual([]);
		const active = (await call("GET", "/v1/admin/users?sort=active", null, owner)).data.users;
		expect(active.map((row) => row.id.slice(11))).toEqual(["amy", "ben", "cat"]);
		expect(active[1].planName).toBe("Pro");
		const overview = (await call("GET", "/v1/admin/overview", null, owner)).data;
		expect(overview.plans).toEqual([{ id: "", name: "Free", users: 2 }, { id: "pro", name: "Pro", users: 1 }]);
	});

	it("opens one user with real numbers, and never tells the user which key answered", async () => {
		const { call, owner, amy } = await start();
		await call("POST", "/v1/chat/completions", ask("fast"), amy);
		await call("POST", "/v1/chat/completions", ask("fast"), amy);
		await call("POST", "/v1/chat/completions", ask("smart"), amy);
		const detail = (await call("GET", "/v1/admin/users/clerk-user_amy", null, owner)).data;
		expect(detail.limits).toEqual({ dailyRequests: 100, dailyTokens: 1500000, own: false });
		expect(detail.todayByModel.map(({ model, requests }) => [model, requests])).toEqual([["fast", 2], ["smart", 1]]);
		expect(detail.recent).toHaveLength(3);
		expect(detail.recent[0]).toMatchObject({ model: "smart", provider: "A", status: 200 });
		expect(detail.user.today.requests).toBe(3);
		expect((await call("GET", "/v1/admin/users/nobody", null, owner)).status).toBe(404);
		const mine = (await call("GET", "/v1/me", null, amy)).data;
		expect(Object.keys(mine.recent[0]).sort()).toEqual(["at", "input", "model", "output", "status"]);
	});
});
