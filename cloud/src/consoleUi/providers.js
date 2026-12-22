/**
 * The Providers tab: model providers and their keys, limits and a Test
 * button. Kite tries them by priority and skips one that is busy, out of
 * its limits or failing.
 * @param {any} ui
 */
export default function providersTab(ui) {
	const { api, el, say, fmt, me } = ui;
	const PRESETS = [
		["Custom", ""], ["OpenRouter", "https://openrouter.ai/api/v1"], ["DeepSeek", "https://api.deepseek.com/v1"],
		["Moonshot (Kimi)", "https://api.moonshot.ai/v1"], ["Z.ai (GLM)", "https://api.z.ai/api/paas/v4"],
		["Google Gemini", "https://generativelanguage.googleapis.com/v1beta/openai"], ["Groq", "https://api.groq.com/openai/v1"],
		["OpenAI", "https://api.openai.com/v1"], ["Anthropic", "https://api.anthropic.com/v1"],
		["Mistral", "https://api.mistral.ai/v1"], ["Together", "https://api.together.xyz/v1"], ["Cerebras", "https://api.cerebras.ai/v1"],
	];
	const manage = me.can.includes("providers");
	const pick = ui.parts.modelPicker(ui);
	return render;

	async function render($root) {
		const data = await api("GET", "/v1/admin/providers");
		const $form = el("div");
		const head = el(
			"div",
			{ className: "row" },
			el("span", { className: `pill ${data.secretReady ? "ok" : "bad"}`, textContent: data.secretReady ? "keys encrypted" : "PROVIDER_KEY_SECRET missing" }),
			manage ? el("button", { type: "button", textContent: "Add provider", onclick: () => form($form, null, $root) }) : "",
		);
		$root.replaceChildren(
			head,
			$form,
			...(data.providers.length ? data.providers.map((p) => card(p, $form, $root)) : [el("p", { textContent: "No providers yet." })]),
		);
	}


	function card(p, $form, $root) {
		const h = p.health || {};
		const state = !p.enabled ? ["off", "bad"] : h.pausedFor ? [`paused ${h.pausedFor}s: ${h.reason}`, "bad"] : ["ready", "ok"];
		const limits = [p.rpm ? `${p.rpm}/min` : "", p.concurrency ? `${p.concurrency} at once` : "", p.dailyTokens ? `${fmt(p.dailyTokens)} tokens/day` : ""].filter(Boolean).join(" · ") || "no limits";
		const $result = el("p", { className: "mut" });
		const actions = manage
			? [
					el("button", { type: "button", textContent: "Test", onclick: async () => {
						$result.textContent = "Testing…";
						try {
							const r = await api("POST", `/v1/admin/providers/${p.id}/test`, {});
							$result.textContent = `${r.ok ? `Works: ${r.model} replied "${r.reply}"` : `Not working: ${r.message}`} (${r.ms} ms)`;
						} catch (error) { $result.textContent = error.message; }
					} }),
					el("button", { type: "button", className: "plain", textContent: "Edit", onclick: () => form($form, p, $root) }),
					el("button", { type: "button", className: "plain", textContent: p.enabled ? "Turn off" : "Turn on", onclick: () => save({ ...p, enabled: !p.enabled }, $root) }),
					el("button", { type: "button", className: "plain danger", textContent: "Delete", onclick: async () => {
						if (!confirm(`Delete ${p.name}?`)) return;
						await api("DELETE", `/v1/admin/providers/${p.id}`);
						render($root);
					} }),
				]
			: [];
		return el(
			"div",
			{ className: "card" },
			el("div", { className: "row" }, el("h2", { textContent: p.name }), el("span", { className: `pill ${state[1]}`, textContent: state[0] }), el("span", { className: "pill", textContent: `priority ${p.priority}` })),
			el("p", { className: "mut", textContent: `${p.baseUrl} · key …${p.keyHint}` }),
			el("p", { textContent: `Models: ${p.models.map((m) => (m.id === m.upstream ? m.id : `${m.id} → ${m.upstream}`)).join(", ")}` }),
			el("p", { className: "mut", textContent: `Limits: ${limits} · today ${p.today.requests} requests, ${fmt(p.today.tokens)} tokens · now ${h.active || 0} running, ${h.lastMinute || 0} in the last minute` }),
			$result,
			el("div", { className: "row" }, ...actions),
		);
	}

	function form($form, p, $root) {
		const input = (props) => el("input", props);
		const $preset = el("select", {}, ...PRESETS.map(([label, url]) => el("option", { value: url, textContent: label })));
		const $name = input({ maxLength: 60, placeholder: "e.g. DeepSeek account 1", value: p?.name || "" });
		const $url = input({ inputMode: "url", placeholder: "https://…/v1", value: p?.baseUrl || "" });
		const $key = input({ type: "password", autocomplete: "off", placeholder: p ? `Empty = keep …${p.keyHint}` : "Paste the key" });
		const $models = el("textarea", { placeholder: "deepseek-chat\nkimi = moonshotai/kimi-k2", value: p ? p.models.map((m) => (m.id === m.upstream ? m.id : `${m.id} = ${m.upstream}`)).join("\n") : "" });
		const num = (value) => input({ type: "number", min: "0", value: String(value) });
		const $rpm = num(p?.rpm ?? 10);
		const $con = num(p?.concurrency ?? 5);
		const $tokens = num(p?.dailyTokens ?? 0);
		const $priority = num(p?.priority ?? 100);
		const $enabled = input({ type: "checkbox", checked: p ? p.enabled : true, style: "width:auto" });
		$preset.value = PRESETS.some(([, url]) => url === p?.baseUrl) ? p.baseUrl : "";
		$preset.onchange = () => { if ($preset.value) $url.value = $preset.value; };
		const field = (label, node) => el("div", {}, el("label", { textContent: label }), node);
		$form.replaceChildren(
			el(
				"form",
				{ className: "card", onsubmit: (event) => {
					event.preventDefault();
					save({ id: p?.id, name: $name.value, baseUrl: $url.value, key: $key.value, models: $models.value, rpm: $rpm.value, concurrency: $con.value, dailyTokens: $tokens.value, priority: $priority.value, enabled: $enabled.checked }, $root);
				} },
				el("h2", { textContent: p ? `Edit ${p.name}` : "Add provider" }),
				field("Type", $preset), field("Name", $name), field("Endpoint (OpenAI-compatible)", $url), field("API key", $key),
				pick(() => ({ id: p?.id, baseUrl: $url.value, key: $key.value }), $models),
				field('Models: one per line. "kite-name" or "kite-name = provider-model-id"', $models),
				el("div", { className: "grid" }, field("Requests / minute (0 = no limit)", $rpm), field("At once (0 = no limit)", $con), field("Tokens / day (0 = no limit)", $tokens), field("Priority (lower first)", $priority)),
				el("label", {}, $enabled, " Enabled"),
				el("div", { className: "row" }, el("button", { type: "submit", textContent: "Save" }), el("button", { type: "button", className: "plain", textContent: "Cancel", onclick: () => $form.replaceChildren() })),
			),
		);
		$name.focus();
	}

	async function save(provider, $root) {
		say("Saving…");
		try {
			await api("POST", "/v1/admin/providers", provider);
			say("Saved.");
			render($root);
		} catch (error) {
			say(error.message);
		}
	}
}
