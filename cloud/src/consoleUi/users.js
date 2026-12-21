/**
 * The Users tab: search, usage, block, personal limits, sign out, delete,
 * and "Make team member" for the founder.
 * @param {any} ui
 */
export default function usersTab(ui) {
	const { api, el, fmt, say, me, ago } = ui;
	let query = "";
	let page = 0;
	return render;

	async function render($root) {
		const data = await api("GET", `/v1/admin/users?q=${encodeURIComponent(query)}&page=${page}`);
		const $search = el("input", { type: "search", placeholder: "Search name or id", value: query });
		$search.onchange = () => {
			query = $search.value.trim();
			page = 0;
			render($root);
		};
		const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
		$root.replaceChildren(
			el("div", { className: "row" }, $search),
			el("p", { className: "mut", textContent: `${data.total} users · page ${page + 1} of ${pages}` }),
			...(data.users.length ? data.users.map((user) => row(user, $root)) : [el("p", { textContent: "No users found." })]),
			el(
				"div",
				{ className: "row" },
				button("Previous", page > 0, () => { page--; render($root); }),
				button("Next", page + 1 < pages, () => { page++; render($root); }),
			),
		);
	}


	function row(user, $root) {
		const limits = user.limits || {};
		const own = [limits.dailyRequests !== undefined ? `${limits.dailyRequests} requests/day` : "", limits.dailyTokens !== undefined ? `${fmt(limits.dailyTokens)} tokens/day` : ""].filter(Boolean).join(", ");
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
		const actions = [];
		if (me.can.includes("users.block")) {
			actions.push(el("button", { type: "button", className: "plain", textContent: user.blocked ? "Unblock" : "Block", onclick: () => {
				if (!user.blocked && !confirm(`Block ${user.login}? They are signed out everywhere.`)) return;
				act("POST", `/v1/admin/users/${id}/block`, { blocked: !user.blocked }, user.blocked ? "Unblocked." : "Blocked.");
			} }));
		}
		if (me.can.includes("users.signout")) {
			actions.push(el("button", { type: "button", className: "plain", textContent: "Sign out", onclick: () => act("POST", `/v1/admin/users/${id}/signout`, {}, "Signed out on every device.") }));
		}
		if (me.can.includes("users.limits")) {
			actions.push(el("button", { type: "button", className: "plain", textContent: "Limits", onclick: () => {
				const requests = prompt("Requests per day for this user (empty = the plan's)", limits.dailyRequests ?? "");
				if (requests === null) return;
				const tokens = prompt("Tokens per day for this user (empty = the plan's)", limits.dailyTokens ?? "");
				if (tokens === null) return;
				act("POST", `/v1/admin/users/${id}/limits`, { dailyRequests: requests, dailyTokens: tokens }, "Limits saved.");
			} }));
		}
		if (me.can.includes("team") && user.clerkId) {
			actions.push(el("button", { type: "button", className: "plain", textContent: "Make team member", onclick: () => ui.go("team", { userId: user.clerkId, name: user.login }) }));
		}
		if (me.can.includes("users.delete")) {
			actions.push(el("button", { type: "button", className: "plain danger", textContent: "Delete", onclick: () => {
				if (!confirm(`Delete ${user.login} and all their usage? This cannot be undone.`)) return;
				act("DELETE", `/v1/admin/users/${id}`, null, "Deleted.");
			} }));
		}
		return el(
			"div",
			{ className: "card" },
			el("div", { className: "row" }, el("h2", { textContent: user.login }), user.blocked ? el("span", { className: "pill bad", textContent: "blocked" }) : el("span", { className: "pill ok", textContent: "active" })),
			el("p", { className: "mut small", textContent: user.id }),
			el("p", { textContent: `Today ${user.today.requests} requests, ${fmt(user.today.tokens)} tokens · all time ${fmt(user.total.requests)} requests, ${fmt(user.total.tokens)} tokens` }),
			el("p", { className: "mut", textContent: `Joined ${user.created ? new Date(user.created).toLocaleDateString() : "?"} · last active ${user.lastActive ? `${ago(Date.now() - user.lastActive)} ago` : "never"}${own ? ` · own limits: ${own}` : ""}` }),
			el("div", { className: "row" }, ...actions),
		);
	}

	function button(text, enabled, onclick) {
		return el("button", { type: "button", className: "plain", textContent: text, disabled: !enabled, onclick });
	}
}
