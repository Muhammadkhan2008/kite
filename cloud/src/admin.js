/**
 * The founder console's API behind /admin. A Clerk sign-in is checked, the
 * user's role is looked up (founder from the server's env, the team from the
 * database) and each route needs a permission of that role. Every change is
 * written to the audit log.
 */

import adminGateway from "./adminGateway.js";
import adminModels from "./adminModels.js";
import adminOverview from "./adminOverview.js";
import adminPlans from "./adminPlans.js";
import adminProviders from "./adminProviders.js";
import adminTeam from "./adminTeam.js";
import adminUsers from "./adminUsers.js";
import { can, ownerIds, ROLES, roleOf } from "./roles.js";

/**
 * @param {{store: any, pool: any, box: any, clerk: any, gateway: any, env: Record<string, string>, now: () => number, dayStart: (time: number) => number, settings: any}} deps
 * @returns {(request: Request, pathname: string) => Promise<Response>}
 */
export default function adminRoutes(deps) {
	const { store, clerk, env, now, gateway } = deps;
	const owners = ownerIds(env);
	const routes = [
		...adminOverview({ ...deps, owners }),
		...adminProviders(deps),
		...adminModels(deps),
		...adminGateway(deps),
		...adminPlans(deps),
		...adminUsers({ ...deps, owners }),
		...adminTeam({ ...deps, owners }),
	];

	return async function handle(request, pathname) {
		if (!clerk) return json({ error: { message: "Admin needs Clerk sign-in." } }, 404);
		let userId;
		try {
			const token = /^Bearer (.+)$/.exec(request.headers.get("authorization") || "")?.[1];
			({ userId } = await clerk.verify(token));
		} catch (error) {
			return json({ error: { message: error.message } }, 401);
		}
		const team = (await store.listTeam?.()) || [];
		const role = roleOf(userId, owners, team);
		if (!role) {
			return json(
				{
					error: {
						code: "kite_not_admin",
						message: `This account is not on the Kite Cloud team. Its id is ${userId}: the founder can add it on the Team tab.`,
						userId,
					},
				},
				403,
			);
		}
		if (request.method === "GET" && pathname === "/v1/admin/me") {
			const name = team.find((member) => member.userId === userId)?.name || "";
			return json({ userId, role, label: ROLES[role].label, name, can: ROLES[role].can, gateway: Boolean(gateway) });
		}
		for (const route of routes) {
			if (route.method !== request.method) continue;
			const match = route.path.exec(pathname);
			if (!match) continue;
			if (!can(role, route.need)) {
				return json(
					{ error: { code: "kite_forbidden", message: `${ROLES[role].label} cannot do this.` } },
					403,
				);
			}
			const actor = { userId, role };
			const audit = (action, target = "", detail = {}) =>
				store.addAudit?.({ at: now(), actor: userId, action, target, detail });
			return route.run({ request, match, actor, audit });
		}
		return json({ error: { message: "Not found" } }, 404);
	};
}

export function json(data, status = 200) {
	return new Response(JSON.stringify(data), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}

export function bad(message, status = 400) {
	return json({ error: { message } }, status);
}

export async function body(request) {
	return (await request.json().catch(() => null)) || {};
}
