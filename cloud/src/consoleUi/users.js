/**
 * The Users tab: search, filters and sorting, usage, plan, details, block,
 * personal limits, sign out, delete, and "Make team member" for the founder.
 * @param {any} ui
 */
export default function usersTab(ui) {
	const { api, el, fmt, say, me, ago, plural } = ui;
	const details = ui.parts.userDetail(ui);
	const view = { q: "", show: "", sort: "new", page: 0 };
	let plans = [];
	return render;

	async function render($root, options) {
		if (options?.show !== undefined) Object.assign(view, { q: "", page: 0, show: options.show });
		// "show" is a filter, or "plan:<id>" for the users of one plan.
		const params = new URLSearchParams({ q: view.q, page: view.page, sort: view.sort });
		if (view.show.startsWith("plan:")) params.set("plan", view.show.slice(5));
		else params.set("filter", view.show);
		const [data, planData] = await Promise.all([api("GET", `/v1/admin/users?${params}`), api("GET", "/v1/admin/plans")]);
		plans = planData.plans;
		const change = (next) => {
			Object.assign(view, { page: 0 }, next);
			render($root).catch((error) => say(error.message));
		};
		const $search = el("input", { type: "search", placeholder: "Search name or id", value: view.q, onchange: () => change({ q: $search.value.trim() }) });
		const $show = select(
			[["", "All users"], ["active", "Active today"], ["limits", "Own limits"], ["blocked", "Blocked"], ...plans.map((plan) => [`plan:${plan.id}`, `Plan: ${plan.name}`])],
			view.show,
			(value) => change({ show: value }),
		);
		const $sort = select([["new", "Newest first"], ["active", "Last active first"]], view.sort, (value) => change({ sort: value }));
		const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
		$root.replaceChildren(
			el("div", { className: "row" }, $search),
			el("div", { className: "grid row2" }, $show, $sort),
			el("p", { className: "mut", textContent: `${plural(data.total, "user")}${pages > 1 ? ` · page ${view.page + 1} of ${pages}` : ""}` }),
			...(data.users.length ? data.users.map((user) => row(user, $root)) : [el("p", { textContent: view.q || view.show ? "No users match." : "No users yet." })]),
			pages > 1
				? el(
						"div",
						{ className: "row" },
						button("Previous", view.page > 0, () => change({ page: view.page - 1 })),
						button("Next", view.page + 1 < pages, () => change({ page: view.page + 1 })),
					)
				: "",
		);
	}

	function select(items, value, onpick) {
		const $select = el("select", { onchange: () => onpick($select.value) }, ...items.map(([id, text]) => el("option", { value: id, textContent: text, selected: id === value })));
		return $select;
	}

	function row(user, $root) {
		const limits = user.limits || {};
		const own = [limits.dailyRequests !== undefined ? `${plural(limits.dailyRequests, "request")}/day` : "", limits.dailyTokens !== undefined ? `${plural(limits.dailyTokens, "token")}/day` : ""].filter(Boolean).join(", ");
		const $limits = el("div", { hidden: true });
		const act = async (method, path, body, done) => {
			try {
				await api(method, path, body);
				say(done);
				await render($root);
			} catch (error) {
				say(error.message);
			}
		};
		const id = encodeURIComponent(user.id);
		const $details = el("div", { hidden: true });
		const actions = [
			button("Details", true, async () => {
				if (!$details.hidden) {
					$details.hidden = true;
					return;
				}
				try {
					$details.replaceChildren(await details(user, plans, act));
					$details.hidden = false;
				} catch (error) {
					say(error.message);
				}
			}),
		];
		// Only a founder may block, sign out or delete a founder's account.
		const locked = user.founder && me.role !== "owner";
		if (me.can.includes("users.block") && !locked) {
			actions.push(el("button", { type: "button", className: "plain", textContent: user.blocked ? "Unblock" : "Block", onclick: () => {
				if (!user.blocked && !confirm(`Block ${user.login}? They are signed out everywhere.`)) return;
				act("POST", `/v1/admin/users/${id}/block`, { blocked: !user.blocked }, user.blocked ? "Unblocked." : "Blocked.");
			} }));
		}
		if (me.can.includes("users.signout") && !locked) {
			actions.push(el("button", { type: "button", className: "plain", textContent: "Sign out", onclick: () => act("POST", `/v1/admin/users/${id}/signout`, {}, "Signed out on every device.") }));
		}
		if (me.can.includes("users.limits")) {
			actions.push(el("button", { type: "button", className: "plain", textContent: "Limits", onclick: () => {
				if ($limits.hidden) $limits.replaceChildren(limitsForm(user, limits, act));
				$limits.hidden = !$limits.hidden;
			} }));
		}
		if (me.can.includes("team") && user.clerkId && !user.founder) {
			actions.push(el("button", { type: "button", className: "plain", textContent: "Make team member", onclick: () => ui.go("team", { userId: user.clerkId, name: user.login }) }));
		}
		if (me.can.includes("users.delete") && !locked) {
			actions.push(el("button", { type: "button", className: "plain danger", textContent: "Delete", onclick: () => {
				if (!confirm(`Delete ${user.login} and all their usage? This cannot be undone.`)) return;
				act("DELETE", `/v1/admin/users/${id}`, null, "Deleted.");
			} }));
		}
		return el(
			"div",
			{ className: "card" },
			el(
				"div",
				{ className: "row" },
				el("h2", { textContent: user.login }),
				user.blocked ? el("span", { className: "pill bad", textContent: "blocked" }) : "",
				el("span", { className: "pill", textContent: user.planName }),
				user.founder ? el("span", { className: "pill", textContent: "founder" }) : "",
			),
			el("p", { className: "mut small", textContent: user.id }),
			el("p", { textContent: `Today ${plural(user.today.requests, "request")}, ${plural(user.today.tokens, "token")} · all time ${plural(user.total.requests, "request")}, ${plural(user.total.tokens, "token")}` }),
			el("p", { className: "mut", textContent: `Joined ${user.created ? new Date(user.created).toLocaleDateString() : "?"} · last active ${user.lastActive ? `${ago(Date.now() - user.lastActive)} ago` : "never"}${own ? ` · own limits: ${own}` : ""}` }),
			el("div", { className: "row" }, ...actions),
			$limits,
			$details,
		);
	}

	/** Daily limits for one user; empty means the plan's, 0 means none at all. */
	function limitsForm(user, limits, act) {
		const input = (value) => el("input", { type: "number", min: "0", value: value ?? "", placeholder: "Plan's" });
		const $requests = input(limits.dailyRequests);
		const $tokens = input(limits.dailyTokens);
		return el(
			"form",
			{
				className: "limits",
				onsubmit: (event) => {
					event.preventDefault();
					act("POST", `/v1/admin/users/${encodeURIComponent(user.id)}/limits`, { dailyRequests: $requests.value, dailyTokens: $tokens.value }, "Limits saved.");
				},
			},
			el("div", { className: "grid" }, el("div", {}, el("label", { textContent: "Requests per day" }), $requests), el("div", {}, el("label", { textContent: "Tokens per day" }), $tokens)),
			el("p", { className: "mut small", textContent: "Empty = the plan's limit. 0 = this user cannot use Kite Cloud (their own API key still works)." }),
			el(
				"div",
				{ className: "row" },
				el("button", { type: "submit", textContent: "Save limits" }),
				el("button", { type: "button", className: "plain", textContent: "Use the plan's", onclick: () => act("POST", `/v1/admin/users/${encodeURIComponent(user.id)}/limits`, {}, "This user is back on the plan's limits.") }),
			),
		);
	}

	function button(text, enabled, onclick) {
		return el("button", { type: "button", className: "plain", textContent: text, disabled: !enabled, onclick });
	}
}
