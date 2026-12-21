import { bad, body, json } from "./admin.js";
import { count } from "./settings.js";

const PAGE = 50;

/**
 * Kite Cloud's users: search, usage, block, personal limits, sign out and
 * delete. Blocking also signs the user out everywhere. Only a founder can
 * block, sign out or delete a founder's own Kite account.
 * @param {{store: any, now: () => number, dayStart: (time: number) => number, owners: string[]}} deps
 */
export default function adminUsers({ store, now, dayStart, owners }) {
	const one = (tail = "") => new RegExp(`^/v1/admin/users/([\\w-]+)${tail}$`);
	return [
		{ method: "GET", path: /^\/v1\/admin\/users$/, need: "view", run: list },
		{ method: "POST", path: one("/block"), need: "users.block", run: block },
		{ method: "POST", path: one("/limits"), need: "users.limits", run: limits },
		{ method: "POST", path: one("/signout"), need: "users.signout", run: signOut },
		{ method: "DELETE", path: one(), need: "users.delete", run: remove },
	];

	async function list({ request }) {
		const url = new URL(request.url);
		const query = String(url.searchParams.get("q") || "").trim().slice(0, 80);
		const page = Math.max(0, count(url.searchParams.get("page")));
		const { total, users } = await store.listUsers({ query, limit: PAGE, offset: page * PAGE });
		const stats = await store.userStats(
			users.map((user) => user.id),
			dayStart(now()),
		);
		return json({
			total,
			page,
			pageSize: PAGE,
			users: users.map((user) => ({
				...user,
				...stats[user.id],
				// The Clerk id, for appointing this user to the team.
				clerkId: clerkIdOf(user.id),
				founder: owners.includes(clerkIdOf(user.id)),
			})),
		});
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
		await store.removeUser(user.id);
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
