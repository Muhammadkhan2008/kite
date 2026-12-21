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
		async listUsers({ query = "", limit = 50, offset = 0 } = {}) {
			const q = query.toLowerCase();
			const all = [...users.values()]
				.filter((user) => !q || `${user.id} ${user.login}`.toLowerCase().includes(q))
				.sort((a, b) => b.created - a.created);
			return { total: all.length, users: all.slice(offset, offset + limit).map(copy) };
		},
		async updateUser(id, { blocked, limits }) {
			const user = users.get(id);
			if (!user) return null;
			if (blocked !== undefined) user.blocked = blocked;
			if (limits !== undefined) user.limits = limits;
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
			settings = structuredClone(value);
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
