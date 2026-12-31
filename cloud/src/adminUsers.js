import { bad, body, json } from "./admin.js";
import { count, planOf } from "./settings.js";

const PAGE = 50;

/**
 * Kite Cloud's users: search and filters, usage, details, plan, block,
 * personal limits, sign out and delete. Blocking also signs the user out everywhere. Only a founder can
 * block, sign out or delete a founder's own Kite account.
 * @param {{store: any, settings: any, accounts: any, now: () => number, dayStart: (time: number) => number, owners: string[]}} deps
 */
export default function adminUsers({ store, settings, accounts, now, dayStart, owners }) {
	const one = (tail = "") => new RegExp(`^/v1/admin/users/([\\w-]+)${tail}$`);
	return [
		{ method: "GET", path: /^\/v1\/admin\/users$/, need: "view", run: list },
		{ method: "GET", path: one(), need: "view", run: detail },
		{ method: "POST", path: one("/plan"), need: "users.limits", run: setPlan },
		{ method: "POST", path: one("/block"), need: "users.block", run: block },
		{ method: "POST", path: one("/limits"), need: "users.limits", run: limits },
		{ method: "POST", path: one("/signout"), need: "users.signout", run: signOut },
		{ method: "DELETE", path: one(), need: "users.delete", run: remove },
	];

	async function list({ request }) {
		const url = new URL(request.url);
		const param = (name) => String(url.searchParams.get(name) || "").trim();
		const page = Math.max(0, count(param("page")));
		const plan = url.searchParams.has("plan") ? param("plan") : undefined;
		const since = dayStart(now());
		const { total, users } = await store.listUsers({
			query: param("q").slice(0, 80),
			filter: ["blocked", "limits", "active"].includes(param("filter")) ? param("filter") : "",
			plan,
			sort: param("sort") === "active" ? "active" : "new",
			since,
			limit: PAGE,
			offset: page * PAGE,
		});
		const [stats, current] = await Promise.all([
			store.userStats(
				users.map((user) => user.id),
				since,
			),
			settings.get(),
		]);
		return json({
			total,
			page,
			pageSize: PAGE,
			users: users.map((user) => ({
				...user,
				...stats[user.id],
				planName: planOf(user, current).name,
				// The Clerk id, for appointing this user to the team.
				clerkId: clerkIdOf(user.id),
				founder: owners.includes(clerkIdOf(user.id)),
			})),
		});
	}

	/** One user: plan, limits in force, today's use per model, recent requests. */
	async function detail({ match }) {
		const user = await store.getUser(match[1]);
		if (!user) return bad("User not found.", 404);
		const since = dayStart(now());
		const [stats, current, recent, providers, todayByModel] = await Promise.all([
			store.userStats([user.id], since),
			settings.get(),
			store.recentUsage(user.id, 30),
			store.listProviders(),
			store.modelsOf(user.id, since),
		]);
		const names = Object.fromEntries(providers.map((provider) => [provider.id, provider.name]));
		const plan = planOf(user, current);
		const own = user.limits || {};
		return json({
			user: { ...user, mail: undefined, ...stats[user.id], founder: owners.includes(clerkIdOf(user.id)) },
			plan,
			limits: {
				dailyRequests: own.dailyRequests ?? plan.dailyRequests,
				dailyTokens: own.dailyTokens ?? plan.dailyTokens,
				own: Object.keys(own).length > 0,
			},
			todayByModel,
			recent: recent.map(({ providerId, ...row }) => ({
				...row,
				provider: providerId ? names[providerId] || "(removed provider)" : "",
			})),
		});
	}

	async function setPlan({ request, match, audit }) {
		const input = await body(request);
		const id = String(input.plan || "");
		const current = await settings.get();
		if (id && !current.plans.some((plan) => plan.id === id)) return bad("There is no such plan.");
		const user = await store.updateUser(match[1], { plan: id });
		if (!user) return bad("User not found.", 404);
		await audit("user.plan", user.id, { login: user.login, plan: planOf(user, current).name });
		return json({ user });
	}

	async function block({ request, match, actor, audit }) {
		const { blocked } = await body(request);
		const refused = await guard(match[1], actor);
		if (refused) return refused;
		const user = await store.updateUser(match[1], { blocked: blocked !== false });
		if (user.blocked) await store.removeSessionsOf(user.id);
		await audit(user.blocked ? "user.block" : "user.unblock", user.id, { login: user.login });
		return json({ user });
	}

	async function limits({ request, match, audit }) {
		const input = await body(request);
		const value = {};
		for (const key of ["dailyRequests", "dailyTokens"]) {
			if (input[key] !== undefined && input[key] !== "" && input[key] !== null) {
				value[key] = count(input[key]);
			}
		}
		const user = await store.updateUser(match[1], { limits: value });
		if (!user) return bad("User not found.", 404);
		await audit("user.limits", user.id, {
			login: user.login,
			requests: value.dailyRequests ?? "plan",
			tokens: value.dailyTokens ?? "plan",
		});
		return json({ user });
	}

	async function signOut({ match, actor, audit }) {
		const refused = await guard(match[1], actor);
		if (refused) return refused;
		const user = await store.getUser(match[1]);
		await store.removeSessionsOf(user.id);
		await audit("user.signout", user.id, { login: user.login });
		return json({ ok: true });
	}

	async function remove({ match, actor, audit }) {
		const refused = await guard(match[1], actor);
		if (refused) return refused;
		const user = await store.getUser(match[1]);
		await accounts.forget(user.id);
		await audit("user.delete", user.id, { login: user.login });
		return json({ ok: true });
	}

	/** A refusal for a missing user, or a founder's account touched by the team. */
	async function guard(id, actor) {
		const user = await store.getUser(id);
		if (!user) return bad("User not found.", 404);
		if (owners.includes(clerkIdOf(user.id)) && actor.role !== "owner") {
			return bad("This is a founder's account. Only a founder can block, sign out or delete it.", 403);
		}
		return null;
	}
}

function clerkIdOf(id) {
	return id.startsWith("clerk-") ? id.slice(6) : "";
}
