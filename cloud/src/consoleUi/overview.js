/**
 * The Overview tab: today's numbers, the last 7 days, and the health of
 * the database, server and every provider key. Runs in the browser; it
 * only uses what `ui` passes in.
 * @param {any} ui
 */
export default function overviewTab(ui) {
	const { api, el, fmt, card } = ui;
	return async function render($root) {
		const data = await api("GET", "/v1/admin/overview");
		const h = data.health;
		const s = data.settings;
		const tile = (label, value) =>
			el("div", { className: "tile" }, el("b", { textContent: value }), el("span", { textContent: label }));
		const notes = [];
		if (s.maintenance) notes.push(el("p", { className: "warn", textContent: `Maintenance on: ${s.maintenance}` }));
		if (!s.signupsOpen) notes.push(el("p", { className: "warn", textContent: "New sign-ups are closed." }));
		if (!h.models) notes.push(el("p", { className: "warn", textContent: "No models yet: add a provider so users can chat." }));
		const max = Math.max(1, ...data.week.days.map((day) => day.requests));
		const bars = data.week.days.map((day) =>
			el(
				"div",
				{ className: "bar", title: `${new Date(day.day).toDateString()}: ${day.requests} requests` },
				el("i", { style: `height:${Math.round((day.requests / max) * 100)}%` }),
				el("span", { textContent: new Date(day.day).toUTCString().slice(5, 7) }),
			),
		);
		$root.replaceChildren(
			...notes,
			el(
				"div",
				{ className: "tiles" },
				tile("users", fmt(data.users)),
				tile("requests today", fmt(data.today.requests)),
				tile("tokens today", fmt(data.today.tokens)),
				tile("errors today", fmt(data.today.errors)),
				tile("active today", fmt(data.today.users)),
			),
			card(
				"Last 7 days",
				bars.length ? el("div", { className: "bars" }, ...bars) : el("p", { textContent: "No requests yet." }),
				el("p", {
					textContent: `Requests by model: ${data.week.models.map((m) => `${m.model} ${fmt(m.requests)}${m.errors ? ` (${m.errors} failed)` : ""}`).join(", ") || "none"}`,
				}),
			),
			card(
				"Health",
				line(h.database.ok ? "ok" : "bad", `Database ${h.database.ok ? `answers in ${h.database.ms} ms` : `down: ${h.database.message}`}`),
				line("ok", `Server up ${ui.ago(h.uptimeSeconds * 1000)}${h.version ? ` · version ${h.version}` : ""}`),
				line(h.models ? "ok" : "bad", `${h.models} models for users`),
				...h.providers.map((p) => {
					const state = !p.enabled ? "off" : p.health?.pausedFor ? `paused ${p.health.pausedFor}s: ${p.health.reason}` : "ready";
					return line(state === "ready" ? "ok" : "bad", `${p.name}: ${state}`);
				}),
			),
		);
	};

	function line(kind, text) {
		return el("p", {}, el("span", { className: `dot ${kind}` }), el("span", { textContent: text }));
	}
}
