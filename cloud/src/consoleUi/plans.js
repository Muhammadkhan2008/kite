/**
 * The Plans tab: every plan with its limits, models and number of users;
 * add, change and delete. The default plan is edited under Settings.
 * @param {any} ui
 */
export default function plansTab(ui) {
	const { api, el, fmt, say, me, plural } = ui;
	const edit = me.can.includes("settings");
	return render;

	async function render($root) {
		const data = await api("GET", "/v1/admin/plans");
		$root.replaceChildren(
			el("p", { className: "mut", textContent: "A plan is a set of daily limits you give to a user on the Users tab. No payment is taken here." }),
			...data.plans.map((plan) => row(plan, data.models, $root)),
			edit ? add(data.models, $root) : el("p", { className: "mut", textContent: "Only the founder and admins can change plans." }),
		);
	}

	function row(plan, models, $root) {
		const $form = el("div", { hidden: true });
		const buttons = [];
		if (edit && !plan.id) {
			buttons.push(el("button", { type: "button", className: "plain", textContent: "Edit in Settings", onclick: () => ui.go("settings") }));
		} else if (edit) {
			buttons.push(
				el("button", { type: "button", className: "plain", textContent: "Edit", onclick: () => {
					if ($form.hidden) $form.replaceChildren(form(plan, models, "Save plan", $root));
					$form.hidden = !$form.hidden;
				} }),
				el("button", { type: "button", className: "plain danger", textContent: "Delete", onclick: async () => {
					if (!confirm(`Delete ${plan.name}? ${plural(plan.users, "user")} go back to the default plan.`)) return;
					await run(() => api("DELETE", `/v1/admin/plans/${plan.id}`), "Plan deleted.", $root);
				} }),
			);
		}
		return el(
			"div",
			{ className: "card" },
			el("div", { className: "row" }, el("h2", { textContent: plan.name }), plan.id ? "" : el("span", { className: "pill ok", textContent: "default" }), el("span", { className: "pill", textContent: plural(plan.users, "user") })),
			el("p", { textContent: `${plural(plan.dailyRequests, "request")} and ${plural(plan.dailyTokens, "token")} a day · answers up to ${fmt(plan.maxOutputTokens)} tokens` }),
			el("p", { className: "mut", textContent: `Models: ${plan.models.length ? plan.models.join(", ") : "all"}` }),
			plan.note ? el("p", { className: "mut", textContent: plan.note }) : "",
			buttons.length ? el("div", { className: "row" }, ...buttons) : "",
			$form,
		);
	}

	function add(models, $root) {
		const blank = { name: "", dailyRequests: "", dailyTokens: "", maxOutputTokens: 8192, models: [], note: "" };
		return el("div", { className: "card" }, el("h2", { textContent: "Add a plan" }), form(blank, models, "Add plan", $root));
	}

	function form(plan, models, action, $root) {
		const field = (label, input) => el("div", {}, el("label", { textContent: label }), input);
		const number = (value, min) => el("input", { type: "number", min, required: true, value: String(value) });
		const $name = el("input", { value: plan.name, maxLength: 30, required: true, placeholder: "Pro" });
		const $requests = number(plan.dailyRequests, "0");
		const $tokens = number(plan.dailyTokens, "0");
		const $output = number(plan.maxOutputTokens, "256");
		const $note = el("input", { value: plan.note, maxLength: 120, placeholder: "Shown to the user in the app" });
		// A model the plan names stays listed even while no provider offers it.
		const boxes = [...new Set([...models, ...plan.models])].map((id) => el("input", { type: "checkbox", value: id, checked: plan.models.includes(id) }));
		return el(
			"form",
			{ className: "limits", onsubmit: (event) => {
				event.preventDefault();
				run(() => api("POST", "/v1/admin/plans", {
					id: plan.id, name: $name.value, dailyRequests: $requests.value, dailyTokens: $tokens.value,
					maxOutputTokens: $output.value, note: $note.value, models: boxes.filter((box) => box.checked).map((box) => box.value),
				}), "Plan saved.", $root);
			} },
			field("Name", $name),
			el("div", { className: "grid" }, field("Requests per day", $requests), field("Tokens per day", $tokens)),
			field("Longest answer (tokens)", $output),
			field("Note", $note),
			el("label", { textContent: "Models (none ticked = all)" }),
			boxes.length ? el("div", { className: "checks" }, ...boxes.map((box) => el("label", {}, box, box.value))) : el("p", { className: "mut small", textContent: "Add a provider first to choose models." }),
			el("div", { className: "row" }, el("button", { type: "submit", textContent: action })),
		);
	}

	async function run(work, done, $root) {
		try {
			await work();
			await render($root);
			say(done);
		} catch (error) {
			say(error.message);
		}
	}
}
