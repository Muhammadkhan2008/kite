/**
 * The Log tab: every change made on /admin, newest first, and who made it.
 * @param {any} ui
 */
export default function logTab(ui) {
	const { api, el } = ui;
	const WORDS = {
		"provider.add": "added provider", "provider.update": "changed provider", "provider.delete": "deleted provider",
		"user.block": "blocked", "user.unblock": "unblocked", "user.limits": "set limits for", "user.signout": "signed out",
		"user.delete": "deleted user", "team.appoint": "appointed", "team.change": "changed role of", "team.remove": "removed from team",
		"settings.change": "changed settings",
	};
	return async function render($root) {
		const { entries } = await api("GET", "/v1/admin/audit");
		$root.replaceChildren(
			...(entries.length
				? entries.map((entry) => {
						const detail = Object.entries(entry.detail || {}).map(([key, value]) => `${key}: ${Array.isArray(value) ? value.join(", ") : value}`).join(" · ");
						return el(
							"div",
							{ className: "card" },
							el("p", { textContent: `${entry.actor} ${WORDS[entry.action] || entry.action} ${entry.target}`.trim() }),
							el("p", { className: "mut small", textContent: `${new Date(entry.at).toLocaleString()}${detail ? ` · ${detail}` : ""}` }),
						);
					})
				: [el("p", { textContent: "No changes yet." })]),
		);
	};
}
