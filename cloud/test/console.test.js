import { afterAll, beforeEach, describe, expect, it } from "vitest";
import memoryStore from "../src/memoryStore.js";
import pgStore from "../src/pgStore.js";
import { ask, setup as setupWith } from "./harness.js";

// The same checks run on the in-memory store and, when
// KITE_TEST_DATABASE_URL is set, on a real Postgres that is emptied before
// each test (so run those with --no-file-parallelism, on a test database).
const url = process.env.KITE_TEST_DATABASE_URL;
const postgres = url ? (await import("postgres")).default : null;
const sql = url ? postgres(url, { prepare: false, onnotice: () => {} }) : null;
const backends = [["memory", () => memoryStore()]];
if (sql) backends.push(["Postgres", () => pgStore(sql)]);
afterAll(() => sql?.end());
let makeStore = backends[0][1];
const setup = (behaviour, extraEnv) => setupWith(behaviour, extraEnv, makeStore());

const ADMIN = "user_adminAAAA0001";
const SUPPORT = "user_supportAA0001";
const VIEWER = "user_viewerAAA0001";

async function withTeam() {
	const kite = await setup();
	const { call, owner, clerkToken } = kite;
	for (const [userId, role] of [
		[ADMIN, "admin"],
		[SUPPORT, "support"],
		[VIEWER, "viewer"],
	]) {
		const result = await call("POST", "/v1/admin/team", { userId, role, name: role }, owner);
		expect(result.status).toBe(200);
	}
	return {
		...kite,
		admin: await clerkToken(ADMIN),
		support: await clerkToken(SUPPORT),
		viewer: await clerkToken(VIEWER),
	};
}

describe.each(backends)("Kite Cloud founder console on %s", (name, make) => {
	beforeEach(async () => {
		makeStore = make;
		if (name === "Postgres") {
			await sql`TRUNCATE kite_cloud.users, kite_cloud.sessions, kite_cloud.pending,
				kite_cloud.usage, kite_cloud.providers, kite_cloud.team, kite_cloud.settings,
				kite_cloud.audit`;
		}
	});

	it("gives the founder every power and the team only its role's", async () => {
		const { call, owner, admin, support, viewer, clerkToken } = await withTeam();
		expect((await call("GET", "/v1/admin/me", null, owner)).data.role).toBe("owner");
		expect((await call("GET", "/v1/admin/me", null, admin)).data.label).toBe("Admin");
		const stranger = await call("GET", "/v1/admin/me", null, await clerkToken("user_x"));
		expect(stranger.status).toBe(403);
		expect(stranger.data.error.userId).toBe("user_x");

		const may = async (token, method, path, body) =>
			(await call(method, path, body, token)).status !== 403;
		for (const token of [owner, admin, support, viewer]) {
			expect(await may(token, "GET", "/v1/admin/overview")).toBe(true);
			expect(await may(token, "GET", "/v1/admin/users")).toBe(true);
		}
		expect(await may(viewer, "POST", "/v1/admin/users/x/block", {})).toBe(false);
		expect(await may(support, "POST", "/v1/admin/users/x/block", {})).toBe(true);
		expect(await may(support, "POST", "/v1/admin/users/x/limits", {})).toBe(false);
		expect(await may(support, "POST", "/v1/admin/settings", {})).toBe(false);
		expect(await may(admin, "POST", "/v1/admin/settings", {})).toBe(true);
		expect(await may(admin, "POST", "/v1/admin/providers", {})).toBe(true);
		expect(await may(admin, "POST", "/v1/admin/team", { userId: VIEWER, role: "admin" })).toBe(
			false,
		);
		expect(await may(admin, "DELETE", `/v1/admin/team/${SUPPORT}`)).toBe(false);
	});

	it("appoints, changes and removes team members, but never the founder", async () => {
		const { call, owner, viewer } = await withTeam();
		const bad = await call("POST", "/v1/admin/team", { userId: "bob", role: "admin" }, owner);
		expect(bad.status).toBe(400);
		const founder = await call("DELETE", "/v1/admin/team/user_owner", null, owner);
		expect(founder.status).toBe(400);
		const asOwner = await call("POST", "/v1/admin/team", { userId: VIEWER, role: "owner" }, owner);
		expect(asOwner.status).toBe(400);

		await call("POST", "/v1/admin/team", { userId: `clerk-${VIEWER}`, role: "support" }, owner);
		expect((await call("GET", "/v1/admin/me", null, viewer)).data.role).toBe("support");
		const team = (await call("GET", "/v1/admin/team", null, owner)).data;
		expect(team.members.map((member) => member.role)).toEqual([
			"owner",
			"admin",
			"support",
			"support",
		]);
		expect(team.members[0].fixed).toBe(true);
		await call("DELETE", `/v1/admin/team/${VIEWER}`, null, owner);
		expect((await call("GET", "/v1/admin/me", null, viewer)).status).toBe(403);
	});

	it("lists, searches, blocks, limits, signs out and deletes users", async () => {
		const { call, owner, support, admin, user, addProvider } = await withTeam();
		await addProvider({ name: "A", baseUrl: "https://a.example/v1", key: "k-a", models: "fast" });
		const amy = await user("user_amy");
		await user("user_ben");
		await call("POST", "/v1/chat/completions", ask("fast"), amy);

		const listed = (await call("GET", "/v1/admin/users?q=amy", null, owner)).data;
		expect(listed.total).toBe(1);
		const [row] = listed.users;
		expect(row).toMatchObject({ id: "clerk-user_amy", clerkId: "user_amy", blocked: false });
		expect(row.today).toEqual({ requests: 1, tokens: 20 });
		expect(row.lastActive).toBeGreaterThan(0);

		await call("POST", "/v1/admin/users/clerk-user_amy/limits", { dailyRequests: 1 }, admin);
		const limited = await call("POST", "/v1/chat/completions", ask("fast"), amy);
		expect(limited.status).toBe(429);
		expect((await call("GET", "/v1/me", null, amy)).data.usage.limitRequests).toBe(1);

		const blocked = await call("POST", "/v1/admin/users/clerk-user_amy/block", {}, support);
		expect(blocked.data.user.blocked).toBe(true);
		expect((await call("GET", "/v1/me", null, amy)).status).toBe(401);
		const again = await user("user_amy");
		expect(again).toBeUndefined();

		await call("POST", "/v1/admin/users/clerk-user_amy/block", { blocked: false }, support);
		const back = await user("user_amy");
		expect((await call("GET", "/v1/me", null, back)).status).toBe(200);
		await call("POST", "/v1/admin/users/clerk-user_amy/signout", {}, support);
		expect((await call("GET", "/v1/me", null, back)).status).toBe(401);

		expect((await call("DELETE", "/v1/admin/users/clerk-user_ben", null, admin)).status).toBe(200);
		expect((await call("GET", "/v1/admin/users", null, owner)).data.total).toBe(1);
	});

	it("blocks a signed-in session at once and still lets the user leave", async () => {
		const { call, store, owner, user } = await setup();
		const amy = await user("user_amy");
		await store.updateUser("clerk-user_amy", { blocked: true });
		const me = await call("GET", "/v1/me", null, amy);
		expect(me.status).toBe(403);
		expect(me.data.error.code).toBe("kite_blocked");
		expect((await call("POST", "/v1/signout", {}, amy)).status).toBe(200);
		expect(owner).toBeTruthy();
	});

	it("runs maintenance, announcements, sign-ups and limits from the settings", async () => {
		const { call, owner, user, addProvider } = await setup();
		await addProvider({ name: "A", baseUrl: "https://a.example/v1", key: "k-a", models: "fast, smart" });
		const amy = await user("user_amy");

		await call(
			"POST",
			"/v1/admin/settings",
			{ announcement: "New models today", dailyRequests: 40, modelLimits: "smart = 1" },
			owner,
		);
		const status = (await call("GET", "/v1/status")).data;
		expect(status.announcement).toBe("New models today");
		expect(status.plan.dailyRequests).toBe(40);
		expect((await call("GET", "/v1/me", null, amy)).data.announcement).toBe("New models today");
		expect((await call("POST", "/v1/chat/completions", ask("smart"), amy)).status).toBe(200);
		const smart = await call("POST", "/v1/chat/completions", ask("smart"), amy);
		expect(smart.status).toBe(429);
		expect(smart.data.error.message).toContain("smart");
		expect((await call("POST", "/v1/chat/completions", ask("fast"), amy)).status).toBe(200);

		await call("POST", "/v1/admin/settings", { maintenance: "Back at 6 pm." }, owner);
		const down = await call("POST", "/v1/chat/completions", ask("fast"), amy);
		expect(down.status).toBe(503);
		expect(down.data.error.message).toBe("Back at 6 pm.");
		expect((await call("GET", "/v1/status")).data.ok).toBe(false);
		await call("POST", "/v1/admin/settings", { maintenance: "" }, owner);
		expect((await call("GET", "/v1/status")).data.ok).toBe(true);

		await call("POST", "/v1/admin/settings", { signupsOpen: false }, owner);
		expect(await user("user_new")).toBeUndefined();
		expect(await user("user_amy")).toBeTruthy();
	});

	it("reports health, usage by day, model and provider, and an audit log", async () => {
		const { call, owner, user, addProvider } = await setup({
			"b.example": () => new Response("{}", { status: 500 }),
		});
		await addProvider({ name: "B", baseUrl: "https://b.example/v1", key: "k-b", models: "fast", priority: 1 });
		await addProvider({ name: "A", baseUrl: "https://a.example/v1", key: "k-a", models: "fast", priority: 2 });
		const amy = await user("user_amy");
		await call("POST", "/v1/chat/completions", ask("fast"), amy);
		await call("POST", "/v1/admin/users/clerk-user_amy/block", {}, owner);

		const overview = (await call("GET", "/v1/admin/overview", null, owner)).data;
		expect(overview.users).toBe(1);
		expect(overview.today).toMatchObject({ requests: 1, tokens: 20, users: 1 });
		expect(overview.health.database.ok).toBe(true);
		expect(overview.health.providers.find((p) => p.name === "B").health.pausedFor).toBeGreaterThan(0);

		const usage = (await call("GET", "/v1/admin/usage?days=30", null, owner)).data;
		expect(usage.models).toEqual([{ model: "fast", requests: 1, tokens: 20, errors: 0 }]);
		expect(usage.providers[0]).toMatchObject({ name: "A", requests: 1 });

		const log = (await call("GET", "/v1/admin/audit", null, owner)).data.entries;
		expect(log.map((entry) => entry.action)).toEqual(["user.block", "provider.add", "provider.add"]);
		expect(log[0]).toMatchObject({ actor: "user_owner", target: "clerk-user_amy" });
		expect(JSON.stringify(log)).not.toContain("k-a");
	});
});
