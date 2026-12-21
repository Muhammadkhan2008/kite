/**
 * The founder console's part of the Postgres store: users, team, settings,
 * audit log and usage reports. See schema.pg.sql.
 * @param {any} sql a `postgres` (porsager/postgres) client
 */
export default function pgConsole(sql) {
	return {
		async listUsers({ query = "", limit = 50, offset = 0 } = {}) {
			const like = `%${query.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
			const where = query ? sql`WHERE id ILIKE ${like} OR login ILIKE ${like}` : sql``;
			const [{ total }] = await sql`SELECT COUNT(*) AS total FROM kite_cloud.users ${where}`;
			const rows = await sql`
				SELECT id, login, created, blocked, limits FROM kite_cloud.users ${where}
				ORDER BY created DESC LIMIT ${limit} OFFSET ${offset}`;
			return { total: Number(total), users: rows.map(user) };
		},
		async updateUser(id, { blocked, limits }) {
			const [row] = await sql`
				UPDATE kite_cloud.users SET
					blocked = COALESCE(${blocked ?? null}::boolean, blocked),
					limits = COALESCE(${limits === undefined ? null : sql.json(limits)}::jsonb, limits)
				WHERE id = ${id}
				RETURNING id, login, created, blocked, limits`;
			return row ? user(row) : null;
		},
		async removeSessionsOf(userId) {
			await sql`DELETE FROM kite_cloud.sessions WHERE user_id = ${userId}`;
		},
		async userStats(ids, since) {
			const stats = {};
			for (const id of ids) {
				stats[id] = {
					today: { requests: 0, tokens: 0 },
					total: { requests: 0, tokens: 0 },
					lastActive: 0,
				};
			}
			if (!ids.length) return stats;
			const rows = await sql`
				SELECT user_id,
					COUNT(*) FILTER (WHERE status = 200) AS requests,
					COALESCE(SUM(input + output) FILTER (WHERE status = 200), 0) AS tokens,
					COUNT(*) FILTER (WHERE status = 200 AND at >= ${since}) AS today_requests,
					COALESCE(SUM(input + output) FILTER (WHERE status = 200 AND at >= ${since}), 0) AS today_tokens,
					MAX(at) AS last_active
				FROM kite_cloud.usage WHERE user_id IN ${sql(ids)} GROUP BY user_id`;
			for (const row of rows) {
				stats[row.user_id] = {
					today: { requests: Number(row.today_requests), tokens: Number(row.today_tokens) },
					total: { requests: Number(row.requests), tokens: Number(row.tokens) },
					lastActive: Number(row.last_active || 0),
				};
			}
			return stats;
		},
		async usageReport(since) {
			const days = await sql`
				SELECT (at / 86400000) * 86400000 AS day, ${totals(sql)}, COUNT(DISTINCT user_id) AS users
				FROM kite_cloud.usage WHERE at >= ${since} GROUP BY 1 ORDER BY 1`;
			const models = await sql`
				SELECT model, ${totals(sql)} FROM kite_cloud.usage WHERE at >= ${since}
				GROUP BY model ORDER BY requests DESC LIMIT 50`;
			const providers = await sql`
				SELECT provider_id, ${totals(sql)} FROM kite_cloud.usage
				WHERE at >= ${since} AND provider_id IS NOT NULL
				GROUP BY provider_id ORDER BY requests DESC LIMIT 100`;
			return {
				days: days.map((row) => ({ day: Number(row.day), ...numbers(row), users: Number(row.users) })),
				models: models.map((row) => ({ model: row.model, ...numbers(row) })),
				providers: providers.map((row) => ({ providerId: row.provider_id, ...numbers(row) })),
			};
		},
		async listTeam() {
			const rows = await sql`SELECT * FROM kite_cloud.team ORDER BY added`;
			return rows.map((row) => ({
				userId: row.user_id,
				role: row.role,
				name: row.name,
				addedBy: row.added_by,
				added: Number(row.added),
			}));
		},
		async saveTeam({ userId, role, name, addedBy, added }) {
			await sql`
				INSERT INTO kite_cloud.team (user_id, role, name, added_by, added)
				VALUES (${userId}, ${role}, ${name}, ${addedBy}, ${added})
				ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role, name = EXCLUDED.name`;
		},
		async removeTeam(userId) {
			await sql`DELETE FROM kite_cloud.team WHERE user_id = ${userId}`;
		},
		async getSettings() {
			const [row] = await sql`SELECT value FROM kite_cloud.settings WHERE id = 'main'`;
			return row?.value || {};
		},
		async saveSettings(value) {
			await sql`
				INSERT INTO kite_cloud.settings (id, value, updated) VALUES ('main', ${sql.json(value)}, ${Date.now()})
				ON CONFLICT (id) DO UPDATE SET value = EXCLUDED.value, updated = EXCLUDED.updated`;
		},
		async addAudit({ at, actor, action, target, detail }) {
			await sql`
				INSERT INTO kite_cloud.audit (at, actor, action, target, detail)
				VALUES (${at}, ${actor}, ${action}, ${target || ""}, ${sql.json(detail || {})})`;
		},
		async listAudit(limit) {
			const rows = await sql`SELECT * FROM kite_cloud.audit ORDER BY id DESC LIMIT ${limit}`;
			return rows.map((row) => ({
				id: Number(row.id),
				at: Number(row.at),
				actor: row.actor,
				action: row.action,
				target: row.target,
				detail: row.detail || {},
			}));
		},
		async ping() {
			await sql`SELECT 1`;
			return true;
		},
	};
}

/** A user row as the app uses it. */
export function user(row) {
	return {
		id: row.id,
		login: row.login,
		created: Number(row.created || 0),
		blocked: Boolean(row.blocked),
		limits: row.limits || {},
	};
}

function totals(sql) {
	return sql`
		COUNT(*) FILTER (WHERE status = 200) AS requests,
		COALESCE(SUM(input + output) FILTER (WHERE status = 200), 0) AS tokens,
		COUNT(*) FILTER (WHERE status <> 200) AS errors`;
}

function numbers(row) {
	return {
		requests: Number(row.requests),
		tokens: Number(row.tokens),
		errors: Number(row.errors),
	};
}
