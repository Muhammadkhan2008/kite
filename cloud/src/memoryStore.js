/**
 * In-memory storage for tests and local development. Same interface as
 * the D1 store in d1Store.js.
 * @returns {import("./app.js").Store}
 */
export default function memoryStore() {
	const users = new Map();
	const sessions = new Map();
	let ledger = [];
	return {
		async upsertUser(githubId, login) {
			const id = `gh-${githubId}`;
			users.set(id, { id, login });
			return users.get(id);
		},
		async addSession(hash, userId, expires) {
			sessions.set(hash, { userId, expires });
		},
		async userForSession(hash) {
			const session = sessions.get(hash);
			if (!session || session.expires < Date.now()) return null;
			return users.get(session.userId) || null;
		},
		async removeSession(hash) {
			sessions.delete(hash);
		},
		async addUsage(entry) {
			ledger.push(entry);
		},
		async usageSince(userId, since) {
			const mine = ledger.filter(
				(entry) => entry.userId === userId && entry.at >= since && entry.status === 200,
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
				.map(({ at, model, input, output, status }) => ({ at, model, input, output, status }));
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
