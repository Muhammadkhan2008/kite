/**
 * One user opened on the Users tab: today's use against the limits in
 * force, the plan, use per model and the last requests (counts only).
 * @param {any} ui
 * @returns {(user: any, plans: any[], act: Function) => Promise<HTMLElement>}
 */
export default function userDetailPart(ui) {
	const { api, el, fmt, me, plural } = ui;
	return async function open(user, plans, act) {
		const id = encodeURIComponent(user.id);
		const data = await api("GET", `/v1/admin/users/${id}`);
		const $plan = el(
			"select",
			{ onchange: () => act("POST", `/v1/admin/users/${id}/plan`, { plan: $plan.value }, "Plan changed.") },
			...plans.map((plan) => el("option", { value: plan.id, textContent: plan.name, selected: plan.id === data.plan.id })),
		);
		return el(
			"div",
			{ className: "limits" },
			meter("Requests today", data.user.today.requests, data.limits.dailyRequests),
			meter("Tokens today", data.user.today.tokens, data.limits.dailyTokens),
			el("label", { textContent: "Plan" }),
			me.can.includes("users.limits") ? $plan : el("p", { textContent: data.plan.name }),
			data.limits.own ? el("p", { className: "mut small", textContent: "This user's own limits replace the plan's." }) : "",
			el("h3", { textContent: "Today by model" }),
			...(data.todayByModel.length
				? data.todayByModel.map((row) => pair(row.model, `${fmt(row.requests)} ok · ${plural(row.tokens, "token")}${row.errors ? ` · ${row.errors} failed` : ""}`))
				: [el("p", { className: "mut", textContent: "No requests today." })]),
			el("h3", { textContent: "Last requests" }),
			...(data.recent.length
				? data.recent.map((row) =>
						pair(
							`${new Date(row.at).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · ${row.model}`,
							`${row.status === 200 ? plural(row.input + row.output, "token") : `failed (${row.status})`}${row.provider ? ` · ${row.provider}` : ""}`,
						),
					)
				: [el("p", { className: "mut", textContent: "No requests yet." })]),
		);
	};

	function pair(left, right) {
		return el("p", { className: "split small" }, el("span", { textContent: left }), el("span", { className: "mut", textContent: right }));
	}

	function meter(label, used, limit) {
		const share = Math.min(100, Math.round((used / Math.max(1, limit)) * 100));
		return el(
			"div",
			{},
			el("p", { className: "split small", style: "border:0;margin:6px 0 0" }, el("span", { textContent: label }), el("span", { className: "mut", textContent: `${fmt(used)} of ${fmt(limit)}` })),
			el("div", { className: used >= limit ? "meter full" : "meter" }, el("i", { style: `width:${share}%` })),
		);
	}
}
