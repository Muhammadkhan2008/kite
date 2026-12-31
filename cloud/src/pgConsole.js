/**
 * The founder console's part of the Postgres store: users, team, settings,
 * audit log and usage reports. See schema.pg.sql.
 * @param {any} sql a `postgres` (porsager/postgres) client
 */
export default function pgConsole(sql) {
	return {
		/**
		 * One page of users. filter: "" | "blocked" | "limits" | "active" (used
		 * since `since`); plan: a plan id ("" = the default plan); sort: "new"
		 * | "active" (last request first).
		 */
		async listUsers({ query = "", filter = "", plan, sort = "new", since = 0, limit = 50, offset = 0 } = {}) {
			const like = `%${query.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
			const parts = [sql`TRUE`];
			if (query) parts.push(sql`(u.id ILIKE ${like} OR u.login ILIKE ${like})`);
			if (filter === "blocked") parts.push(sql`u.blocked`);
			if (filter === "limits") parts.push(sql`u.limits <> '{}'::jsonb`);
			if (filter === "active") {
				parts.push(sql`EXISTS (SELECT 1 FROM kite_cloud.usage g WHERE g.user_id = u.id AND g.at >= ${since})`);
			}
			if (plan !== undefined) parts.push(sql`u.plan = ${plan}`);
			const where = parts.reduce((all, part) => sql`${all} AND ${part}`);
			const order =
				sort === "active"
					? sql`(SELECT MAX(g.at) FROM kite_cloud.usage g WHERE g.user_id = u.id) DESC NULLS LAST, u.created DESC`
					: sql`u.created DESC`;
			const [{ total }] = await sql`SELECT COUNT(*) AS total FROM kite_cloud.users u WHERE ${where}`;
			const rows = await sql`
				SELECT u.id, u.login, u.created, u.blocked, u.limits, u.plan FROM kite_cloud.users u
				WHERE ${where} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`;
			return { total: Number(total), users: rows.map(user) };
		},
		/** A user's answered requests and tokens per model since `since`. */
		async modelsOf(userId, since) {
			const rows = await sql`
				SELECT model, ${totals(sql)} FROM kite_cloud.usage
				WHERE user_id = ${userId} AND at >= ${since} GROUP BY model ORDER BY requests DESC`;
			return rows.map((row) => ({ model: row.model, ...numbers(row) }));
		},
		async usersByPlan() {
			const rows = await sql`SELECT plan, COUNT(*) AS users FROM kite_cloud.users GROUP BY plan`;
			return Object.fromEntries(rows.map((row) => [row.plan, Number(row.users)]));
		},
		/** Users of a deleted plan go back to the default plan; how many. */
		async leavePlan(plan) {
			const rows = await sql`UPDATE kite_cloud.users SET plan = '' WHERE plan = ${plan} RETURNING id`;
			return rows.length;
		},
		async updateUser(id, { blocked, limits, plan }) {
			const [row] = await sql`
				UPDATE kite_cloud.users SET
					blocked = COALESCE(${blocked ?? null}::boolean, blocked),
					limits = COALESCE(${limits === undefined ? null : sql.json(limits)}::jsonb, limits),
					plan = COALESCE(${plan ?? null}::text, plan)
				WHERE id = ${id}
				RETURNING id, login, created, blocked, limits, plan`;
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
		/** Merges the changed fields, so two people saving do not undo each other. */
		async saveSettings(value) {
			await sql`
				INSERT INTO kite_cloud.settings (id, value, updated) VALUES ('main', ${sql.json(value)}, ${Date.now()})
				ON CONFLICT (id) DO UPDATE SET value = kite_cloud.settings.value || EXCLUDED.value, updated = EXCLUDED.updated`;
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
		plan: row.plan || "",
		...(row.mail ? { mail: row.mail } : {}),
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
