import { body, json } from "./admin.js";
import { GATEWAY_ID } from "./gateway.js";
import { ROLES } from "./roles.js";
import { planOf } from "./settings.js";

const DAY = 24 * 60 * 60 * 1000;
const STARTED = Date.now();

/**
 * The founder's dashboard: health, usage reports, settings and the audit
 * log of changes made on /admin.
 * @param {{store: any, pool: any, env: Record<string, string>, now: () => number, dayStart: (time: number) => number, settings: any, owners: string[], errors: any}} deps
 */
export default function adminOverview({ store, pool, env, now, dayStart, settings, owners, errors }) {
	return [
		{ method: "GET", path: /^\/v1\/admin\/overview$/, need: "view", run: overview },
		{ method: "GET", path: /^\/v1\/admin\/usage$/, need: "view", run: usage },
		{ method: "GET", path: /^\/v1\/admin\/settings$/, need: "view", run: getSettings },
		{ method: "POST", path: /^\/v1\/admin\/settings$/, need: "settings", run: saveSettings },
		{ method: "GET", path: /^\/v1\/admin\/audit$/, need: "view", run: audit },
	];

	async function overview({ request }) {
		const [week, users, byPlan, providers, database, current, models] = await Promise.all([
			report(daysOf(request)),
			store.countUsers(),
			store.usersByPlan(),
			pool.configured(),
			checkDatabase(),
			settings.get(),
			pool.models(),
		]);
		return json({
			users,
			today: week.days.at(-1),
			week,
			health: {
				database,
				uptimeSeconds: Math.round((Date.now() - STARTED) / 1000),
				version: String(env.RENDER_GIT_COMMIT || "").slice(0, 7),
				models: models.length,
				providers: providers.map((provider) => ({
					id: provider.id,
					name: provider.name,
					enabled: provider.enabled,
					health: pool.health(provider),
				})),
			},
			errors: errors.list().slice(0, 10),
			settings: current,
			plans: planCounts(byPlan, current),
		});
	}

	/** Users per plan; users on a deleted plan count on the default plan. */
	function planCounts(byPlan, current) {
		const counts = new Map([["", 0], ...current.plans.map((plan) => [plan.id, 0])]);
		for (const [id, users] of Object.entries(byPlan)) {
			const real = counts.has(id) ? id : "";
			counts.set(real, counts.get(real) + users);
		}
		return [...counts].map(([id, users]) => ({ id, name: planOf({ plan: id }, current).name, users }));
	}

	async function usage({ request }) {
		return json(await report(daysOf(request)));
	}

	/** The last `days` days, every day listed (0 when quiet), providers named. */
	async function report(days) {
		const today = dayStart(now());
		const since = today - (days - 1) * DAY;
		const [raw, providers] = await Promise.all([store.usageReport(since), store.listProviders()]);
		const byDay = new Map(raw.days.map((day) => [day.day, day]));
		const names = { [GATEWAY_ID]: "ApiDoct" };
		for (const provider of providers) names[provider.id] = provider.name;
		const sum = (rows) => rows.reduce((total, row) => total + row.errors, 0);
		return {
			// Failed requests that no key took (every key paused, busy or failing).
			unanswered: Math.max(0, sum(raw.days) - sum(raw.providers)),
			days: [...Array(days).keys()].map((index) => {
				const day = since + index * DAY;
				return byDay.get(day) || { day, requests: 0, tokens: 0, errors: 0, users: 0 };
			}),
			models: raw.models,
			providers: raw.providers.map((row) => ({
				...row,
				name: names[row.providerId] || "(removed provider)",
			})),
		};
	}

	async function getSettings() {
		return json({ settings: await settings.get(), unknownModels: await unknownModels() });
	}

	async function saveSettings({ request, audit: log }) {
		const input = await body(request);
		const before = await settings.get();
		const saved = await settings.save(input);
		const changes = {};
		for (const key of Object.keys(saved)) {
			const old = JSON.stringify(before[key]);
			const after = JSON.stringify(saved[key]);
			if (old !== after) changes[key] = `${shown(before[key])} → ${shown(saved[key])}`;
		}
		if (Object.keys(changes).length) await log("settings.change", "", changes);
		return json({ settings: saved, unknownModels: await unknownModels() });
	}

	/** Models with a daily limit that no provider offers (likely a typo). */
	async function unknownModels() {
		const [current, models] = await Promise.all([settings.get(), pool.models()]);
		const offered = new Set(models.map((model) => model.id));
		return Object.keys(current.modelLimits).filter((id) => !offered.has(id));
	}

	/** The newest changes, with the name of who made each one. */
	async function audit() {
		const [entries, team] = await Promise.all([store.listAudit(100), store.listTeam()]);
		const names = Object.fromEntries(team.map((member) => [member.userId, member.name]));
		return json({
			entries: entries.map((entry) => ({
				...entry,
				actorName: owners.includes(entry.actor)
					? ROLES.owner.label
					: names[entry.actor] || entry.actor,
			})),
		});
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

/** 7 or 30 from ?days=, up to 90. */
function daysOf(request) {
	const days = Number(new URL(request.url).searchParams.get("days")) || 7;
	return Math.min(90, Math.max(1, Math.floor(days)));
}

function shown(value) {
	if (value === "" || value === undefined) return "(empty)";
	if (typeof value === "boolean") return value ? "on" : "off";
	if (Array.isArray(value)) {
		const items = value.map((plan) => `${plan.name} (${plan.dailyRequests}/day, ${plan.dailyTokens} tokens)`);
		return items.length ? items.join("; ") : "(none)";
	}
	if (value && typeof value === "object") {
		const pairs = Object.entries(value).map(([key, item]) => `${key}=${item}`);
		return pairs.length ? pairs.join(", ") : "(none)";
	}
	return String(value);
}
