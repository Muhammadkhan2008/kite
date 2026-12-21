/**
 * Who may do what on /admin. The founder (owner) is set on the server
 * (OWNER_USER_IDS, or ADMIN_USER_IDS for older setups) and cannot be
 * removed from the page. The owner appoints the team: admins, support
 * and viewers.
 */

const VIEW = ["view"];
const SUPPORT = [...VIEW, "users.block", "users.signout"];
const ADMIN = [...SUPPORT, "users.limits", "users.delete", "providers", "settings"];
const OWNER = [...ADMIN, "team"];

export const ROLES = {
	owner: { label: "Founder", can: OWNER },
	admin: { label: "Admin", can: ADMIN },
	support: { label: "Support", can: SUPPORT },
	viewer: { label: "Viewer", can: VIEW },
};

/** Roles the owner can give on the page. */
export const APPOINTABLE = ["admin", "support", "viewer"];

/** @param {Record<string, string>} env */
export function ownerIds(env) {
	return String(env.OWNER_USER_IDS || env.ADMIN_USER_IDS || "")
		.split(",")
		.map((id) => id.trim())
		.filter(Boolean);
}

/**
 * The role of a Clerk user, or null when they are not on the team.
 * @param {string} userId
 * @param {string[]} owners
 * @param {Array<{userId: string, role: string}>} team
 */
export function roleOf(userId, owners, team) {
	if (owners.includes(userId)) return "owner";
	const member = team.find((item) => item.userId === userId);
	return member && ROLES[member.role] ? member.role : null;
}

/** @param {string|null} role @param {string} permission */
export function can(role, permission) {
	return Boolean(role && ROLES[role]?.can.includes(permission));
}
