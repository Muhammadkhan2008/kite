/**
 * The keys on the ApiDoct tab: one card per key and the form for a new one.
 * @param {any} ui
 * @param {any} parts what the tab shares: change() and small builders
 */
export default function gatewayKeysPart(ui, { change, limitsForm, findModels, field, button, row, pill }) {
	const { el, fmt, say, me } = ui;
	const manage = me.can.includes("providers");
	const WORDS = { healthy: "works", unknown: "not checked yet", rate_limited: "at its limit", invalid: "refused by the provider", error: "not reachable" };
	const own = (limit, unit) => (limit == null ? `provider's ${unit}` : limit === 0 ? `no limit ${unit}` : `${fmt(limit)} ${unit}`);
	return { keyCard, addForm };

	function keyCard(key) {
		const state = key.enabled ? WORDS[key.status] || key.status : "off";
		const isFine = key.enabled && ["healthy", "unknown"].includes(key.status);
		const { limits, usage } = key;
		const path = `keys/${key.id}`;
		const $edit = el("div");
		return el(
			"div",
			{ className: "card" },
			row(el("h2", { textContent: key.label || key.platform }), pill(state, isFine ? "ok" : "bad"), pill(key.platform), key.resting ? pill(`${key.resting} models resting`) : ""),
			el("p", { className: "mut", textContent: `key …${key.hint}${key.baseUrl ? ` · ${key.baseUrl}` : ""}` }),
			key.problem && !isFine ? el("p", { className: "small", textContent: key.problem }) : "",
			el("p", { textContent: `Today ${fmt(usage.requestsToday || 0)} requests, ${fmt(usage.tokensToday || 0)} tokens · ${usage.lastMinute || 0} in the last minute` }),
			el("p", { className: "mut", textContent: `Limits: ${own(limits.rpm, "requests/min")} · ${own(limits.rpd, "requests/day")} · ${own(limits.tpd, "tokens/day")}` }),
			$edit,
			manage
				? row(
						button("Test", () => test(key), ""),
						button("Find models", () => findModels($edit, key)),
						button("Limits", () => limitsForm($edit, limits, path, "Empty: the provider's own limit. 0: no limit.")),
						button(key.enabled ? "Turn off" : "Turn on", () => change("PATCH", path, { enabled: !key.enabled }, "Saved.")),
						button("Delete", () => {
							if (confirm(`Delete the key ${key.label || key.platform} (…${key.hint})? It cannot be read back from here.`)) change("DELETE", path, null, "Deleted.");
						}, "plain danger"),
					)
				: "",
		);
	}

	/** One real question with this key, also while it is off. */
	async function test(key) {
		say("Asking the provider…", true);
		await change("POST", `keys/${key.id}/test`, null, "Tested.");
	}

	function addForm($form, platforms) {
		const $platform = el("select", {}, ...platforms.map(({ platform, name }) => el("option", { value: platform, textContent: name })), el("option", { value: "custom", textContent: "Other (OpenAI-compatible address)" }));
		const $label = el("input", { maxLength: 60, placeholder: "e.g. Groq account 1" });
		const $key = el("input", { type: "password", autocomplete: "off", placeholder: "Paste the key" });
		const $url = el("input", { inputMode: "url", placeholder: "https://…/v1" });
		const $models = el("textarea", { placeholder: "one model per line" });
		const $custom = el("div", { hidden: true }, field("Address", $url), field("Models", $models));
		$platform.onchange = () => ($custom.hidden = $platform.value !== "custom");
		$form.replaceChildren(
			el(
				"form",
				{ className: "card", onsubmit: async (event) => {
					event.preventDefault();
					const input = { platform: $platform.value, label: $label.value, key: $key.value, baseUrl: $url.value, models: $models.value };
					if (await change("POST", "keys", input, "Key added. Press Test to try it.")) $form.replaceChildren();
				} },
				el("h2", { textContent: "Add key" }),
				field("Provider", $platform), field("Name", $label), field("API key", $key), $custom,
				row(el("button", { type: "submit", textContent: "Add" }), button("Cancel", () => $form.replaceChildren())),
			),
		);
		$label.focus();
	}
}
