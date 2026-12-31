import pgConsole, { user } from "./pgConsole.js";

/**
 * Postgres storage (Supabase or any Postgres), see schema.pg.sql.
 * Tables live in the kite_cloud schema. Times are milliseconds.
 * @param {any} sql a `postgres` (porsager/postgres) client
 * @returns {import("./app.js").Store}
 */
export default function pgStore(sql) {
	return {
		...pgConsole(sql),
		async listProviders() {
			const rows = await sql`SELECT * FROM kite_cloud.providers ORDER BY priority, created`;
			return rows.map((row) => ({
				id: row.id,
				name: row.name,
				baseUrl: row.base_url,
				keyEnc: row.key_enc,
				keyHint: row.key_hint,
				models: row.models || [],
				rpm: row.rpm,
				concurrency: row.concurrency,
				dailyTokens: Number(row.daily_tokens),
				priority: row.priority,
				enabled: row.enabled,
			}));
		},
		async saveProvider(p) {
			await sql`
				INSERT INTO kite_cloud.providers
					(id, name, base_url, key_enc, key_hint, models, rpm, concurrency, daily_tokens, priority, enabled, created)
				VALUES (${p.id}, ${p.name}, ${p.baseUrl}, ${p.keyEnc}, ${p.keyHint}, ${sql.json(p.models)},
					${p.rpm}, ${p.concurrency}, ${p.dailyTokens}, ${p.priority}, ${p.enabled}, ${Date.now()})
				ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, base_url = EXCLUDED.base_url,
					key_enc = EXCLUDED.key_enc, key_hint = EXCLUDED.key_hint, models = EXCLUDED.models,
					rpm = EXCLUDED.rpm, concurrency = EXCLUDED.concurrency, daily_tokens = EXCLUDED.daily_tokens,
					priority = EXCLUDED.priority, enabled = EXCLUDED.enabled`;
		},
		async removeProvider(id) {
			await sql`DELETE FROM kite_cloud.providers WHERE id = ${id}`;
		},
		async readGatewayBackup() {
			const [row] = await sql`
				SELECT data FROM kite_cloud.gateway_backup ORDER BY started_at DESC LIMIT 1`;
			return row?.data || null;
		},
		/** One copy per start of the gateway, the last five starts. */
		async saveGatewayBackup({ startedAt, savedAt, data }) {
			const saved = await sql`
				INSERT INTO kite_cloud.gateway_backup (started_at, saved_at, data)
				SELECT ${startedAt}, ${savedAt}, ${Buffer.from(data)}
				WHERE NOT EXISTS (SELECT 1 FROM kite_cloud.gateway_backup WHERE started_at > ${startedAt})
				ON CONFLICT (started_at) DO UPDATE SET saved_at = EXCLUDED.saved_at, data = EXCLUDED.data
				RETURNING started_at`;
			await sql`
				DELETE FROM kite_cloud.gateway_backup WHERE started_at NOT IN
					(SELECT started_at FROM kite_cloud.gateway_backup ORDER BY started_at DESC LIMIT 5)`;
			return saved.length > 0;
		},
		async providerTokensSince(providerId, since) {
			const [row] = await sql`
				SELECT COALESCE(SUM(input + output), 0) AS tokens FROM kite_cloud.usage
				WHERE provider_id = ${providerId} AND at >= ${since} AND status = 200`;
			return Number(row?.tokens || 0);
		},
		async providerUsageSince(since) {
			const rows = await sql`
				SELECT provider_id, COUNT(*) AS requests, COALESCE(SUM(input + output), 0) AS tokens
				FROM kite_cloud.usage WHERE at >= ${since} AND status = 200 AND provider_id IS NOT NULL
				GROUP BY provider_id`;
			return Object.fromEntries(
				rows.map((row) => [row.provider_id, { requests: Number(row.requests), tokens: Number(row.tokens) }]),
			);
		},
		async countUsers() {
			const [row] = await sql`SELECT COUNT(*) AS users FROM kite_cloud.users`;
			return Number(row?.users || 0);
		},
		async upsertUser(id, login) {
			await sql`
				INSERT INTO kite_cloud.users (id, login, created) VALUES (${id}, ${login}, ${Date.now()})
				ON CONFLICT (id) DO UPDATE SET login = EXCLUDED.login`;
			return { id, login };
		},
		async getUser(id) {
			const [row] = await sql`
				SELECT id, login, created, blocked, limits, plan, mail FROM kite_cloud.users WHERE id = ${id}`;
			return row ? user(row) : null;
		},
		/** The oldest one, should two people have changed to the same address. */
		async userByMail(mail) {
			const [row] = await sql`
				SELECT id, login, created, blocked, limits, plan, mail FROM kite_cloud.users
				WHERE mail = ${mail} ORDER BY created LIMIT 1`;
			return row ? user(row) : null;
		},
		async setMail(id, mail) {
			await sql`UPDATE kite_cloud.users SET mail = ${mail} WHERE id = ${id}`;
		},
		async addPending({ hash, userCode, expires }) {
			await sql`
				INSERT INTO kite_cloud.pending (hash, user_code, expires)
				VALUES (${hash}, ${userCode}, ${expires})`;
		},
		async approvePending(userCode, userId, now) {
			const rows = await sql`
				UPDATE kite_cloud.pending SET user_id = ${userId}
				WHERE user_code = ${userCode} AND expires > ${now} AND user_id IS NULL
				RETURNING hash`;
			return rows.length > 0;
		},
		async findPending(hash, now) {
			const [row] = await sql`
				SELECT user_id FROM kite_cloud.pending WHERE hash = ${hash} AND expires > ${now}`;
			return row ? { userId: row.user_id || null } : null;
		},
		async removePending(hash) {
			await sql`DELETE FROM kite_cloud.pending WHERE hash = ${hash}`;
		},
		async addSession(hash, userId, expires) {
			await sql`
				INSERT INTO kite_cloud.sessions (hash, user_id, expires)
				VALUES (${hash}, ${userId}, ${expires})`;
		},
		async userForSession(hash) {
			const [row] = await sql`
				SELECT u.id, u.login, u.created, u.blocked, u.limits, u.plan, u.mail FROM kite_cloud.sessions s
				JOIN kite_cloud.users u ON u.id = s.user_id
				WHERE s.hash = ${hash} AND s.expires > ${Date.now()}`;
			return row ? user(row) : null;
		},
		async removeSession(hash) {
			await sql`DELETE FROM kite_cloud.sessions WHERE hash = ${hash}`;
		},
		/** Does nothing when the account was deleted while it was answered. */
		async addUsage({ userId, at, model, input, output, status, providerId = null }) {
			await sql`
				INSERT INTO kite_cloud.usage (user_id, at, model, input, output, status, provider_id)
				SELECT id, ${at}, ${model}, ${input}, ${output}, ${status}, ${providerId}
				FROM kite_cloud.users WHERE id = ${userId}`;
		},
		async usageSince(userId, since, model) {
			const [row] = await sql`
				SELECT COUNT(*) AS requests, COALESCE(SUM(input + output), 0) AS tokens
				FROM kite_cloud.usage WHERE user_id = ${userId} AND at >= ${since} AND status = 200
				${model ? sql`AND model = ${model}` : sql``}`;
			return { requests: Number(row?.requests || 0), tokens: Number(row?.tokens || 0) };
		},
		async recentUsage(userId, limit) {
			const rows = await sql`
				SELECT at, model, input, output, status, provider_id FROM kite_cloud.usage
				WHERE user_id = ${userId} ORDER BY at DESC, id DESC LIMIT ${limit}`;
			return rows.map((row) => ({
				at: Number(row.at),
				model: row.model,
				input: Number(row.input),
				output: Number(row.output),
				status: Number(row.status),
				providerId: row.provider_id || null,
			}));
		},
		async addDeparted({ hash, day, requests, tokens, blocked }) {
			await sql`
				INSERT INTO kite_cloud.departed (hash, day, requests, tokens, blocked)
				VALUES (${hash}, ${day}, ${requests}, ${tokens}, ${blocked})
				ON CONFLICT (hash) DO UPDATE SET day = EXCLUDED.day, requests = EXCLUDED.requests,
					tokens = EXCLUDED.tokens, blocked = EXCLUDED.blocked`;
		},
		async departed(hash) {
			const [row] = await sql`SELECT * FROM kite_cloud.departed WHERE hash = ${hash}`;
			if (!row) return null;
			return {
				day: Number(row.day),
				requests: Number(row.requests),
				tokens: Number(row.tokens),
				blocked: row.blocked,
			};
		},
		async removeUser(userId) {
			await sql.begin((tx) => [
				tx`DELETE FROM kite_cloud.usage WHERE user_id = ${userId}`,
				tx`DELETE FROM kite_cloud.sessions WHERE user_id = ${userId}`,
				tx`DELETE FROM kite_cloud.pending WHERE user_id = ${userId}`,
				tx`DELETE FROM kite_cloud.users WHERE id = ${userId}`,
			]);
		},
		async cleanup(usageBefore, now) {
			await sql`DELETE FROM kite_cloud.usage WHERE at < ${usageBefore}`;
			await sql`DELETE FROM kite_cloud.sessions WHERE expires < ${now}`;
			await sql`DELETE FROM kite_cloud.pending WHERE expires < ${now}`;
			await sql`DELETE FROM kite_cloud.departed WHERE NOT blocked AND day < ${now - 86400000}`;
		},
	};
}
