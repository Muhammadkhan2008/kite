/**
 * The founder console's part of the in-memory store (tests and local
 * development): users, team, settings, audit log and usage reports.
 * @param {{users: Map<string, any>, sessions: Map<string, any>, ledger: () => any[]}} state
 */
export default function memoryConsole({ users, sessions, ledger }) {
	const team = new Map();
	const audit = [];
	let settings = {};
	return {
		async listUsers({ query = "", filter = "", plan, sort = "new", since = 0, limit = 50, offset = 0 } = {}) {
			const q = query.toLowerCase();
			const last = new Map();
			for (const entry of ledger()) last.set(entry.userId, Math.max(last.get(entry.userId) || 0, entry.at));
			const all = [...users.values()]
				.filter((user) => !q || `${user.id} ${user.login}`.toLowerCase().includes(q))
				.filter((user) => filter !== "blocked" || user.blocked)
				.filter((user) => filter !== "limits" || Object.keys(user.limits || {}).length)
				.filter((user) => filter !== "active" || (last.get(user.id) || 0) >= since)
				.filter((user) => plan === undefined || (user.plan || "") === plan)
				.sort((a, b) =>
					sort === "active"
						? (last.get(b.id) || 0) - (last.get(a.id) || 0) || b.created - a.created
						: b.created - a.created,
				);
			return { total: all.length, users: all.slice(offset, offset + limit).map(copy) };
		},
		async modelsOf(userId, since) {
			const models = new Map();
			for (const entry of ledger()) {
				if (entry.userId !== userId || entry.at < since) continue;
				count(group(models, "model", entry.model), entry);
			}
			return [...models.values()].sort((a, b) => b.requests - a.requests);
		},
		async usersByPlan() {
			const counts = {};
			for (const user of users.values()) counts[user.plan || ""] = (counts[user.plan || ""] || 0) + 1;
			return counts;
		},
		async leavePlan(plan) {
			const mine = [...users.values()].filter((user) => user.plan === plan);
			for (const user of mine) user.plan = "";
			return mine.length;
		},
		async updateUser(id, { blocked, limits, plan }) {
			const user = users.get(id);
			if (!user) return null;
			if (blocked !== undefined) user.blocked = blocked;
			if (limits !== undefined) user.limits = limits;
			if (plan !== undefined) user.plan = plan;
			return copy(user);
		},
		async removeSessionsOf(userId) {
			for (const [hash, session] of sessions) {
				if (session.userId === userId) sessions.delete(hash);
			}
		},
		async userStats(ids, since) {
			const stats = {};
			for (const id of ids) stats[id] = blankStats();
			for (const entry of ledger()) {
				const stat = stats[entry.userId];
				if (!stat) continue;
				stat.lastActive = Math.max(stat.lastActive, entry.at);
				if (entry.status !== 200) continue;
				add(stat.total, entry);
				if (entry.at >= since) add(stat.today, entry);
			}
			return stats;
		},
		async usageReport(since) {
			const days = new Map();
			const models = new Map();
			const providers = new Map();
			for (const entry of ledger()) {
				if (entry.at < since) continue;
				const day = Math.floor(entry.at / 86400000) * 86400000;
				const bucket = days.get(day) || { day, requests: 0, tokens: 0, errors: 0, users: new Set() };
				bucket.users.add(entry.userId);
				days.set(day, bucket);
				count(bucket, entry);
				count(group(models, "model", entry.model), entry);
				if (entry.providerId) count(group(providers, "providerId", entry.providerId), entry);
			}
			return {
				days: [...days.values()]
					.sort((a, b) => a.day - b.day)
					.map((bucket) => ({ ...bucket, users: bucket.users.size })),
				models: [...models.values()].sort((a, b) => b.requests - a.requests),
				providers: [...providers.values()].sort((a, b) => b.requests - a.requests),
			};
		},
		async listTeam() {
			return [...team.values()].map((member) => ({ ...member }));
		},
		async saveTeam(member) {
			team.set(member.userId, { ...member });
		},
		async removeTeam(userId) {
			team.delete(userId);
		},
		async getSettings() {
			return structuredClone(settings);
		},
		async saveSettings(value) {
			settings = { ...settings, ...structuredClone(value) };
		},
		async addAudit(entry) {
			audit.push({ id: audit.length + 1, ...entry });
		},
		async listAudit(limit) {
			return audit.slice(-limit).reverse();
		},
		async ping() {
			return true;
		},
	};
}

function copy(user) {
	return {
		id: user.id,
		login: user.login,
		created: user.created || 0,
		blocked: Boolean(user.blocked),
		limits: user.limits || {},
		plan: user.plan || "",
	};
}

function blankStats() {
	return {
		today: { requests: 0, tokens: 0 },
		total: { requests: 0, tokens: 0 },
		lastActive: 0,
	};
}

function add(totals, entry) {
	totals.requests++;
	totals.tokens += entry.input + entry.output;
}

function group(map, key, value) {
	if (!map.has(value)) map.set(value, { [key]: value, requests: 0, tokens: 0, errors: 0 });
	return map.get(value);
}

function count(totals, entry) {
	if (entry.status === 200) add(totals, entry);
	else totals.errors++;
}
