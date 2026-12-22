/**
 * The Log tab: every change made on /admin, newest first, who made it and
 * what changed (settings show old → new).
 * @param {any} ui
 */
export default function logTab(ui) {
	const { api, el } = ui;
	const WORDS = {
		"provider.add": "added provider", "provider.update": "changed provider", "provider.delete": "deleted provider",
		"user.block": "blocked", "user.unblock": "unblocked", "user.limits": "set daily limits for", "user.signout": "signed out",
		"user.delete": "deleted user", "team.appoint": "appointed", "team.change": "changed the role of", "team.remove": "removed from the team",
		"settings.change": "changed settings", "user.plan": "changed the plan of",
		"plan.add": "added the plan", "plan.update": "changed the plan", "plan.delete": "deleted the plan",
	};
	// Detail keys that only name the target; the sentence already shows them.
	const NAMES = ["login", "name"];
	const KEYS = {
		planName: "Plan name", dailyRequests: "Requests per day", dailyTokens: "Tokens per day",
		maxOutputTokens: "Longest answer", modelLimits: "Per-model limits", signupsOpen: "Sign-ups",
		maintenance: "Maintenance", announcement: "Announcement", requests: "Requests per day",
		tokens: "Tokens per day", role: "Role", plan: "Plan", models: "Models", movedUsers: "Users moved to the default plan", planNote: "Plan note", plans: "Plans", enabled: "On", keyChanged: "New key",
	};
	const value = (item) => (item === true ? "yes" : item === false ? "no" : item === "plan" ? "the plan's" : Array.isArray(item) ? item.join(", ") : String(item));
	return async function render($root) {
		const { entries } = await api("GET", "/v1/admin/audit");
		$root.replaceChildren(
			...(entries.length
				? entries.map((entry) => {
						const detail = entry.detail || {};
						const target = detail.login || detail.name || entry.target;
						const rest = Object.entries(detail)
							.filter(([key]) => !NAMES.includes(key))
							.map(([key, item]) => `${KEYS[key] || key}: ${value(item)}`);
						return el(
							"div",
							{ className: "card" },
							el("p", { textContent: `${entry.actorName || entry.actor} ${WORDS[entry.action] || entry.action} ${target}`.trim() }),
							...rest.map((text) => el("p", { className: "mut small", textContent: text })),
							el("p", { className: "mut small", textContent: new Date(entry.at).toLocaleString() }),
						);
					})
				: [el("p", { textContent: "No changes yet." })]),
		);
	};
}
