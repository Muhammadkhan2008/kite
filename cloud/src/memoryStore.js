import memoryConsole from "./memoryConsole.js";

/**
 * In-memory storage for tests and local development. Same interface as
 * pgStore.js.
 * @returns {import("./app.js").Store}
 */
export default function memoryStore() {
	const users = new Map();
	const sessions = new Map();
	const pending = new Map();
	const gone = new Map();
	const providers = new Map();
	let backups = [];
	let ledger = [];
	return {
		...memoryConsole({ users, sessions, ledger: () => ledger }),
		async listProviders() {
			return [...providers.values()].map((provider) => ({ ...provider }));
		},
		async saveProvider(provider) {
			providers.set(provider.id, { ...provider });
		},
		async removeProvider(id) {
			providers.delete(id);
		},
		async readGatewayBackup() {
			return backups[0]?.data || null;
		},
		async saveGatewayBackup(copy) {
			if (backups[0]?.startedAt > copy.startedAt) return false;
			const older = backups.filter(({ startedAt }) => startedAt !== copy.startedAt);
			backups = [copy, ...older].slice(0, 5);
			return true;
		},
		async providerTokensSince(providerId, since) {
			return ledger
				.filter((entry) => entry.providerId === providerId && entry.at >= since && entry.status === 200)
				.reduce((sum, entry) => sum + entry.input + entry.output, 0);
		},
		async providerUsageSince(since) {
			const totals = {};
			for (const entry of ledger) {
				if (entry.at < since || entry.status !== 200 || !entry.providerId) continue;
				totals[entry.providerId] ||= { requests: 0, tokens: 0 };
				totals[entry.providerId].requests++;
				totals[entry.providerId].tokens += entry.input + entry.output;
			}
			return totals;
		},
		async countUsers() {
			return users.size;
		},
		async upsertUser(id, login) {
			const old = users.get(id);
			users.set(id, { blocked: false, limits: {}, plan: "", created: Date.now(), ...old, id, login });
			return { id, login };
		},
		async getUser(id) {
			const user = users.get(id);
			return user ? { ...user } : null;
		},
		async userByMail(mail) {
			const user = [...users.values()].find((item) => item.mail === mail);
			return user ? { ...user } : null;
		},
		async setMail(id, mail) {
			users.get(id).mail = mail;
		},
		async addPending({ hash, userCode, expires }) {
			pending.set(hash, { userCode, expires, userId: null });
		},
		async approvePending(userCode, userId, now) {
			for (const entry of pending.values()) {
				if (entry.userCode === userCode && entry.expires > now && !entry.userId) {
					entry.userId = userId;
					return true;
				}
			}
			return false;
		},
		async findPending(hash, now) {
			const entry = pending.get(hash);
			return entry && entry.expires > now ? { userId: entry.userId } : null;
		},
		async removePending(hash) {
			pending.delete(hash);
		},
		async cleanup(usageBefore, now) {
			ledger = ledger.filter((entry) => entry.at >= usageBefore);
			for (const [hash, session] of sessions) if (session.expires < now) sessions.delete(hash);
			for (const [hash, entry] of pending) if (entry.expires < now) pending.delete(hash);
			for (const [hash, row] of gone) if (!row.blocked && row.day < now - 86400000) gone.delete(hash);
		},
		async addSession(hash, userId, expires) {
			sessions.set(hash, { userId, expires });
		},
		async userForSession(hash) {
			const session = sessions.get(hash);
			if (!session || session.expires < Date.now()) return null;
			const user = users.get(session.userId);
			return user ? { ...user } : null;
		},
		async removeSession(hash) {
			sessions.delete(hash);
		},
		async addUsage(entry) {
			if (users.has(entry.userId)) ledger.push(entry);
		},
		async usageSince(userId, since, model) {
			const mine = ledger.filter(
				(entry) =>
					entry.userId === userId &&
					entry.at >= since &&
					entry.status === 200 &&
					(!model || entry.model === model),
			);
			return {
				requests: mine.length,
				tokens: mine.reduce((sum, entry) => sum + entry.input + entry.output, 0),
			};
		},
		async recentUsage(userId, limit) {
			return ledger
				.filter((entry) => entry.userId === userId)
				.slice(-limit)
				.reverse()
				.map(({ at, model, input, output, status, providerId }) => ({
					at,
					model,
					input,
					output,
					status,
					providerId: providerId ?? null,
				}));
		},
		async addDeparted({ hash, ...row }) {
			gone.set(hash, row);
		},
		async departed(hash) {
			const row = gone.get(hash);
			return row ? { ...row } : null;
		},
		async removeUser(userId) {
			users.delete(userId);
			for (const [hash, session] of sessions) {
				if (session.userId === userId) sessions.delete(hash);
			}
			ledger = ledger.filter((entry) => entry.userId !== userId);
		},
	};
}
