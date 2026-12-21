import { bad, body, json } from "./admin.js";
import { APPOINTABLE, ROLES } from "./roles.js";

const MAX_TEAM = 50;

/**
 * The team the founder appoints: admins, support and viewers, by their
 * Clerk user id. Founders come from the server's env and are shown but
 * cannot be changed here.
 * @param {{store: any, now: () => number, owners: string[]}} deps
 */
export default function adminTeam({ store, now, owners }) {
	return [
		{ method: "GET", path: /^\/v1\/admin\/team$/, need: "view", run: list },
		{ method: "POST", path: /^\/v1\/admin\/team$/, need: "team", run: appoint },
		{ method: "DELETE", path: /^\/v1\/admin\/team\/([\w-]+)$/, need: "team", run: remove },
	];

	async function list() {
		const team = await store.listTeam();
		return json({
			roles: Object.fromEntries(
				Object.entries(ROLES).map(([id, role]) => [id, { label: role.label, can: role.can }]),
			),
			appointable: APPOINTABLE,
			members: [
				...owners.map((userId) => ({ userId, role: "owner", name: "", fixed: true })),
				...team.filter((member) => !owners.includes(member.userId)),
			],
		});
	}

	async function appoint({ request, actor, audit }) {
		const input = await body(request);
		const userId = String(input.userId || "")
			.trim()
			.replace(/^clerk-/, "");
		const role = String(input.role || "");
		const name = String(input.name || "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 60);
		if (!/^user_[A-Za-z0-9]{10,60}$/.test(userId)) {
			return bad('Paste a Clerk user id. It starts with "user_" and is shown to that person on /admin.');
		}
		if (!APPOINTABLE.includes(role)) return bad(`Pick a role: ${APPOINTABLE.join(", ")}.`);
		if (owners.includes(userId)) return bad("This account is a founder already.");
		const team = await store.listTeam();
		const old = team.find((member) => member.userId === userId);
		if (!old && team.length >= MAX_TEAM) return bad("The team is full.");
		await store.saveTeam({
			userId,
			role,
			name,
			addedBy: old?.addedBy || actor.userId,
			added: old?.added || now(),
		});
		await audit(old ? "team.change" : "team.appoint", userId, { role, name });
		return json({ ok: true });
	}

	async function remove({ match, audit }) {
		if (owners.includes(match[1])) return bad("A founder is set on the server and stays.");
		await store.removeTeam(match[1]);
		await audit("team.remove", match[1]);
		return json({ ok: true });
	}
}
