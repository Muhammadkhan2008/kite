/**
 * The Settings tab: the plan everyone gets, per-model daily limits,
 * sign-ups, maintenance and an announcement shown in the app.
 * @param {any} ui
 */
export default function settingsTab(ui) {
	const { api, el, say, me } = ui;
	return async function render($root) {
		const { settings: s, unknownModels } = await api("GET", "/v1/admin/settings");
		const edit = me.can.includes("settings");
		const field = (label, input, note) =>
			el("div", {}, el("label", { textContent: label }), input, note ? el("p", { className: "mut small", textContent: note }) : "");
		const number = (value) => el("input", { type: "number", min: "0", required: true, value: String(value), disabled: !edit });
		const $plan = el("input", { value: s.planName, maxLength: 30, disabled: !edit });
		const $note = el("input", { value: s.planNote, maxLength: 120, disabled: !edit });
		const $upgrade = el("input", { type: "email", value: s.upgradeEmail, maxLength: 120, disabled: !edit, placeholder: "Empty = not shown" });
		const $requests = number(s.dailyRequests);
		const $tokens = number(s.dailyTokens);
		const $output = number(s.maxOutputTokens);
		$output.min = "256";
		const $models = el("textarea", { disabled: !edit, placeholder: "opus = 20\nkimi = 100", value: Object.entries(s.modelLimits).map(([id, n]) => `${id} = ${n}`).join("\n") });
		const $signups = el("input", { type: "checkbox", checked: s.signupsOpen, disabled: !edit, style: "width:auto" });
		const $maintenance = el("input", { value: s.maintenance, maxLength: 300, disabled: !edit, placeholder: "Empty = Kite Cloud is open" });
		const $announcement = el("textarea", { value: s.announcement, maxLength: 500, disabled: !edit, placeholder: "Shown to users in the Kite app" });
		const form = el(
			"form",
			{ className: "card", onsubmit: async (event) => {
				event.preventDefault();
				if ($maintenance.value.trim() && !s.maintenance && !confirm("Turn on maintenance? Users cannot chat until you clear it.")) return;
				try {
					const saved = await api("POST", "/v1/admin/settings", {
						planName: $plan.value, planNote: $note.value, upgradeEmail: $upgrade.value, dailyRequests: $requests.value, dailyTokens: $tokens.value,
						maxOutputTokens: $output.value, modelLimits: $models.value, signupsOpen: $signups.checked,
						maintenance: $maintenance.value, announcement: $announcement.value,
					});
					const odd = saved.unknownModels || [];
					say(odd.length ? `Saved. No provider offers ${odd.join(", ")}: check the model id.` : "Settings saved. They apply within a few seconds.");
					render($root);
				} catch (error) {
					say(error.message);
				}
			} },
			el("h2", { textContent: "Default plan" }),
			el("p", { className: "mut small", textContent: "For every user without a plan of their own. Other plans are on the Plans tab." }),
			field("Plan name", $plan),
			field("Plan note", $note, "Shown to the user in the app."),
			field("Email for plan changes", $upgrade, "Users write here for a bigger plan. Everyone can see it: in the app and when a limit is used up. Then give them the plan on the Users tab."),
			el("div", { className: "grid" }, field("Requests per day", $requests), field("Tokens per day", $tokens)),
			el("p", { className: "mut small", textContent: "Per user, reset at 00:00 UTC. 0 = nobody can use Kite Cloud (own API keys still work). A user's own limits on the Users tab replace these." }),
			field("Longest answer (tokens)", $output, "The most tokens one answer may use. At least 256."),
			field("Per-model requests per user per day", $models, "One per line: model = number, using the model id the Providers tab shows. Use it for expensive models. 0 or a removed line = no extra limit."),
			unknownModels?.length ? el("p", { className: "warn", textContent: `No provider offers ${unknownModels.join(", ")}: this limit does nothing until the id matches a model.` }) : "",
			el("h2", { textContent: "Access" }),
			el("label", {}, $signups, " New users can sign up"),
			field("Maintenance message", $maintenance, "While set, nobody can chat and the app shows this message."),
			field("Announcement", $announcement, "Shown to people who use Kite Cloud: above the AI chat until they dismiss it, and on the Kite Cloud page. Needs Kite 1.0.0 (build 1042) or later."),
			edit ? el("div", { className: "row" }, el("button", { type: "submit", textContent: "Save settings" })) : el("p", { className: "mut", textContent: "Only the founder and admins can change settings." }),
		);
		$root.replaceChildren(form);
	};
}
