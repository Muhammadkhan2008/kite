/**
 * Cloudflare D1 storage (see schema.sql).
 * @param {any} db the D1 binding
 * @returns {import("./app.js").Store}
 */
export default function d1Store(db) {
	return {
		async upsertUser(id, login) {
			await db
				.prepare(
					"INSERT INTO users (id, login, created) VALUES (?1, ?2, ?3) ON CONFLICT(id) DO UPDATE SET login = ?2",
				)
				.bind(id, login, Date.now())
				.run();
			return { id, login };
		},
		async getUser(id) {
			return db.prepare("SELECT id, login FROM users WHERE id = ?1").bind(id).first();
		},
		async addPending({ hash, userCode, expires }) {
			await db
				.prepare("INSERT INTO pending (hash, user_code, expires) VALUES (?1, ?2, ?3)")
				.bind(hash, userCode, expires)
				.run();
		},
		async approvePending(userCode, userId, now) {
			const result = await db
				.prepare(
					"UPDATE pending SET user_id = ?2 WHERE user_code = ?1 AND expires > ?3 AND user_id IS NULL",
				)
				.bind(userCode, userId, now)
				.run();
			return (result.meta?.changes || 0) > 0;
		},
		async findPending(hash, now) {
			const row = await db
				.prepare("SELECT user_id FROM pending WHERE hash = ?1 AND expires > ?2")
				.bind(hash, now)
				.first();
			return row ? { userId: row.user_id || null } : null;
		},
		async removePending(hash) {
			await db.prepare("DELETE FROM pending WHERE hash = ?1").bind(hash).run();
		},
		async cleanup(usageBefore, now) {
			await db.batch([
				db.prepare("DELETE FROM usage WHERE at < ?1").bind(usageBefore),
				db.prepare("DELETE FROM sessions WHERE expires < ?1").bind(now),
				db.prepare("DELETE FROM pending WHERE expires < ?1").bind(now),
			]);
		},
		async addSession(hash, userId, expires) {
			await db
				.prepare("INSERT INTO sessions (hash, user_id, expires) VALUES (?1, ?2, ?3)")
				.bind(hash, userId, expires)
				.run();
		},
		async userForSession(hash) {
			return db
				.prepare(
					"SELECT users.id AS id, users.login AS login FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.hash = ?1 AND sessions.expires > ?2",
				)
				.bind(hash, Date.now())
				.first();
		},
		async removeSession(hash) {
			await db.prepare("DELETE FROM sessions WHERE hash = ?1").bind(hash).run();
		},
		async addUsage({ userId, at, model, input, output, status }) {
			await db
				.prepare(
					"INSERT INTO usage (user_id, at, model, input, output, status) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
				)
				.bind(userId, at, model, input, output, status)
				.run();
		},
		async usageSince(userId, since) {
			const row = await db
				.prepare(
					"SELECT COUNT(*) AS requests, COALESCE(SUM(input + output), 0) AS tokens FROM usage WHERE user_id = ?1 AND at >= ?2 AND status = 200",
				)
				.bind(userId, since)
				.first();
			return { requests: Number(row?.requests || 0), tokens: Number(row?.tokens || 0) };
		},
		async recentUsage(userId, limit) {
			const { results } = await db
				.prepare(
					"SELECT at, model, input, output, status FROM usage WHERE user_id = ?1 ORDER BY at DESC LIMIT ?2",
				)
				.bind(userId, limit)
				.all();
			return results || [];
		},
		async removeUser(userId) {
			await db.batch([
				db.prepare("DELETE FROM usage WHERE user_id = ?1").bind(userId),
				db.prepare("DELETE FROM sessions WHERE user_id = ?1").bind(userId),
				db.prepare("DELETE FROM users WHERE id = ?1").bind(userId),
			]);
		},
	};
}
