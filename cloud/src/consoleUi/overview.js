/**
 * The Overview tab: today's numbers, the last 7 or 30 days (every day
 * shown, quiet days as 0), use per model and per provider key, and the
 * health of the database, server and every key. Runs in the browser; it
 * only uses what `ui` passes in.
 * @param {any} ui
 */
export default function overviewTab(ui) {
	const { api, el, fmt, card, plural } = ui;
	let days = 7;
	return render;

	async function render($root) {
		const data = await api("GET", `/v1/admin/overview?days=${days}`);
		const h = data.health;
		const s = data.settings;
		const week = data.week;
		const notes = [];
		if (s.maintenance) notes.push(el("p", { className: "warn", textContent: `Maintenance on: ${s.maintenance}` }));
		if (!s.signupsOpen) notes.push(el("p", { className: "warn", textContent: "New sign-ups are closed." }));
		if (!h.models) notes.push(el("p", { className: "warn", textContent: "No models yet: add a provider so users can chat." }));
		const total = week.days.reduce((sum, day) => sum + day.requests, 0);
		const failed = week.days.reduce((sum, day) => sum + day.errors, 0);
		const toggle = el(
			"div",
			{ className: "row" },
			...[7, 30].map((count) =>
				el("button", {
					type: "button",
					className: count === days ? "" : "plain",
					textContent: `${count} days`,
					onclick: () => {
						days = count;
						render($root);
					},
				}),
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
				tile("failed today", fmt(data.today.errors)),
				tile("active today", fmt(data.today.users)),
			),
			card(
				`Last ${days} days`,
				toggle,
				el("p", { className: "mut", textContent: `${plural(total, "answered request")}, ${plural(failed, "failed request")}.` }),
				el("div", { className: "bars" }, ...week.days.map(bar)),
				table("By model", week.models.map((m) => [m.model, m])),
				table("By provider key", week.providers.map((p) => [p.name, p])),
				week.unanswered ? el("p", { className: "warn", textContent: `${plural(week.unanswered, "request")} failed because no key could take it (all paused, busy or failing).` }) : "",
			),
			card(
				"Plans",
				...data.plans.map((plan) =>
					el(
						"p",
						{ className: "split" },
						el("span", { textContent: plan.name }),
						el("button", { type: "button", className: "plain", textContent: plural(plan.users, "user"), onclick: () => ui.go("users", { show: `plan:${plan.id}` }) }),
					),
				),
			),
			card(
				"Health",
				line(h.database.ok ? "ok" : "bad", `Database ${h.database.ok ? `answers in ${h.database.ms} ms` : `down: ${h.database.message}`}`),
				line("ok", `Server up ${ui.ago(h.uptimeSeconds * 1000)}${h.version ? ` · version ${h.version}` : ""}`),
				line(h.models ? "ok" : "bad", plural(h.models, "model") + " for users"),
				...h.providers.map((p) => {
					const state = !p.enabled ? "off" : p.health?.pausedFor ? `paused ${p.health.pausedFor}s: ${p.health.reason}` : p.health?.reason ? `last request: ${p.health.reason}` : "ready";
					return line(state === "ready" ? "ok" : "bad", `${p.name}: ${state}`);
				}),
			),
			card(
				"Server errors",
				...(data.errors.length
					? data.errors.map((entry) =>
							el("p", { className: "small", textContent: `${new Date(entry.at).toLocaleString()} · ${entry.id} · ${entry.route} · ${entry.message}` }),
						)
					: [line("ok", "None since the server started.")]),
			),
		);
	}

	function tile(label, value) {
		return el("div", { className: "tile" }, el("b", { textContent: value }), el("span", { textContent: label }));
	}

	function bar(day, index, list) {
		const max = Math.max(1, ...list.map((item) => item.requests + item.errors));
		const date = new Date(day.day);
		const label = list.length <= 7 || date.getUTCDate() % 5 === 1 ? String(date.getUTCDate()) : "";
		return el(
			"div",
			{
				className: "bar",
				title: `${date.toUTCString().slice(0, 11)}: ${day.requests} answered, ${day.errors} failed, ${day.users} users`,
			},
			day.errors ? el("i", { className: "fail", style: `height:${Math.round((day.errors / max) * 100)}%` }) : "",
			el("i", { style: `height:${Math.round((day.requests / max) * 100)}%` }),
			el("span", { textContent: label }),
		);
	}

	function table(title, rows) {
		if (!rows.length) return el("p", { className: "mut", textContent: `${title}: no requests.` });
		return el(
			"div",
			{},
			el("h3", { textContent: title }),
			...rows.map(([name, row]) =>
				el(
					"p",
					{ className: "split" },
					el("span", { textContent: name }),
					el("span", {
						className: "mut",
						textContent: `${fmt(row.requests)} ok · ${fmt(row.tokens)} tokens${row.errors ? ` · ${row.errors} failed` : ""}`,
					}),
				),
			),
		);
	}

	function line(kind, text) {
		return el("p", {}, el("span", { className: `dot ${kind}` }), el("span", { textContent: text }));
	}
}
