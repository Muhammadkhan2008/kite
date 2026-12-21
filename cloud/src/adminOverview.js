import { body, json } from "./admin.js";

const DAY = 24 * 60 * 60 * 1000;
const STARTED = Date.now();

/**
 * The founder's dashboard: health, usage reports, settings and the audit
 * log of changes made on /admin.
 * @param {{store: any, pool: any, env: Record<string, string>, now: () => number, dayStart: (time: number) => number, settings: any}} deps
 */
export default function adminOverview({ store, pool, env, now, dayStart, settings }) {
	return [
		{ method: "GET", path: /^\/v1\/admin\/overview$/, need: "view", run: overview },
		{ method: "GET", path: /^\/v1\/admin\/usage$/, need: "view", run: usage },
		{ method: "GET", path: /^\/v1\/admin\/settings$/, need: "view", run: getSettings },
		{ method: "POST", path: /^\/v1\/admin\/settings$/, need: "settings", run: saveSettings },
		{ method: "GET", path: /^\/v1\/admin\/audit$/, need: "view", run: audit },
	];

	async function overview() {
		const today = dayStart(now());
		const [report, users, providers, database, current] = await Promise.all([
			store.usageReport(today - 6 * DAY),
			store.countUsers(),
			store.listProviders(),
			checkDatabase(),
			settings.get(),
		]);
		const todayRow = report.days.find((day) => day.day === today) || {
			requests: 0,
			tokens: 0,
			errors: 0,
			users: 0,
		};
		return json({
			users,
			today: todayRow,
			week: report,
			health: {
				database,
				uptimeSeconds: Math.round((Date.now() - STARTED) / 1000),
				version: String(env.RENDER_GIT_COMMIT || "").slice(0, 7),
				models: (await pool.models()).length,
				providers: providers.map((provider) => ({
					id: provider.id,
					name: provider.name,
					enabled: provider.enabled,
					health: pool.health(provider.id),
				})),
			},
			settings: current,
		});
	}

	async function usage({ request }) {
		const days = Math.min(90, Math.max(1, Number(new URL(request.url).searchParams.get("days")) || 7));
		const report = await store.usageReport(dayStart(now()) - (days - 1) * DAY);
		const names = Object.fromEntries(
			(await store.listProviders()).map((provider) => [provider.id, provider.name]),
		);
		return json({
			days,
			...report,
			providers: report.providers.map((row) => ({
				...row,
				name: names[row.providerId] || "(removed)",
			})),
		});
	}

	async function getSettings() {
		return json({ settings: await settings.get() });
	}

	async function saveSettings({ request, audit: log }) {
		const input = await body(request);
		const saved = await settings.save(input);
		await log("settings.change", "", { fields: Object.keys(input).filter((key) => key in saved) });
		return json({ settings: saved });
	}

	async function audit() {
		return json({ entries: await store.listAudit(100) });
	}

	async function checkDatabase() {
		const started = Date.now();
		try {
			await store.ping();
			return { ok: true, ms: Date.now() - started };
		} catch (error) {
			return { ok: false, ms: Date.now() - started, message: error?.message || "No answer" };
		}
	}
}
