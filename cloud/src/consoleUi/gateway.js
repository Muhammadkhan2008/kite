/**
 * The ApiDoct tab: the gateway's health and way to choose, the models Kite's
 * users may pick, every key with its limits, and each model's own limits.
 * @param {any} ui
 */
export default function gatewayTab(ui) {
	const { api, el, say, fmt, card, plural, me } = ui;
	const manage = me.can.includes("providers");
	const SIZES = ["Small", "Medium", "Large", "Frontier"];
	const OFF = { "no key": "off: no key", "not offered": "off: the provider does not offer it now" };
	const WAYS = { priority: "In your order", balanced: "Balanced", smartest: "Smartest first", fastest: "Fastest first", reliable: "Most reliable first" };
	const field = (label, node) => el("div", {}, el("label", { textContent: label }), node);
	const button = (textContent, onclick, look = "plain") => el("button", { type: "button", className: look, textContent, onclick });
	const row = (...kids) => el("div", { className: "row row2" }, ...kids);
	const pill = (textContent, look = "") => el("span", { className: `pill ${look}`, textContent });
	const box = (value) => el("input", { type: "number", min: "0", value: value ?? "" });
	let $root;
	return render;

	async function render($place) {
		$root = $place;
		say("Asking ApiDoct… it needs up to a minute when it was asleep.", true);
		const data = await api("GET", "/v1/admin/gateway");
		const findModels = ui.parts.gatewayFind(ui, { refresh: () => render($root).then(() => say("")), filter, button, row });
		const { keyCard, addForm } = ui.parts.gatewayKeys(ui, { change, limitsForm, findModels, field, button, row, pill });
		const working = data.keys.filter((key) => key.enabled && ["healthy", "unknown"].includes(key.status));
		const $form = el("div");
		$root.replaceChildren(
			card(
				"ApiDoct",
				row(
					pill(data.health.reason ? `last request: ${data.health.reason}` : "running", data.health.reason ? "bad" : "ok"),
					pill(`${working.length} of ${plural(data.keys.length, "key")} usable`, working.length ? "ok" : "bad"),
					pill(`${plural(data.day.requests, "request")} in 24 h, ${data.day.successRate}% answered, ${fmt(data.day.tokens)} tokens`),
				),
				el("p", { className: "mut", textContent: "Every Kite Cloud answer comes through ApiDoct. Keys go in here and are never shown again." }),
				way(data),
				manage ? row(button("Check all keys", checkAll, ""), button("Add key", () => addForm($form, data.platforms))) : "",
			),
			$form,
			shownCard(data),
			el("h2", { textContent: "Keys" }),
			...(data.keys.length ? data.keys.map(keyCard) : [el("p", { textContent: "No keys yet. Kite Cloud cannot answer without one." })]),
			modelsCard(data),
		);
	}

	function way({ strategy, strategies }) {
		const $way = el("select", { disabled: !manage }, ...strategies.map((id) => el("option", { value: id, textContent: WAYS[id] || id })));
		$way.value = strategy;
		$way.onchange = () => change("PUT", "routing", { strategy: $way.value }, "Saved.");
		return field("How it chooses between models and keys", $way);
	}

	/** Which models users see in Kite. */
	function shownCard({ usable, shown }) {
		const picked = new Set(shown);
		const ids = [...new Set([...shown, ...usable.map((model) => model.id)])];
		const $result = el("p", { className: "mut" });
		const $rows = el("div", { className: "checks picks" }, ...ids.map((id) => {
			const isUsable = usable.some((model) => model.id === id);
			const $tick = el("input", { type: "checkbox", checked: picked.has(id), disabled: !manage });
			$tick.onchange = () => ($tick.checked ? picked.add(id) : picked.delete(id));
			return el("label", {}, $tick, ` ${id}${isUsable ? "" : " (no key can use it now)"}`);
		}));
		const $find = el("input", { type: "search", placeholder: "Find a model", ariaLabel: "Find a model" });
		$find.oninput = () => filter($rows, $find.value);
		return card(
			"Models for Kite's users",
			el("p", { className: "mut", textContent: picked.size ? `${plural(picked.size, "model")} shown in Kite. The first one is the default.` : 'Nothing ticked: users get "auto", ApiDoct\'s own choice.' }),
			$find,
			$rows,
			$result,
			manage
				? row(
						button("Save", () => change("PUT", "shown", { models: [...picked] }, "Saved. Kite shows them within a minute."), ""),
						button("Test the ticked ones", () => testAll([...picked].length ? [...picked] : ["auto"], $result)),
					)
				: "",
		);
	}

	async function testAll(models, $result) {
		$result.replaceChildren();
		for (const model of models) {
			const $line = el("div", { textContent: `${model}: asking…` });
			$result.append($line);
			try {
				const r = await api("POST", "/v1/admin/gateway/test", { model });
				$line.textContent = r.ok ? `${model}: works, replied "${r.reply}" (${r.by}, ${r.ms} ms)` : `${model}: not working: ${r.message}`;
			} catch (error) {
				$line.textContent = `${model}: ${error.message}`;
			}
		}
	}

	/** Every model a key exists for, with its own switch and limits. */
	function modelsCard({ models, keys }) {
		const platforms = new Set(keys.filter((key) => key.enabled).map((key) => key.platform));
		const mine = models.filter((model) => platforms.has(model.platform));
		const $rows = el("div", { className: "picks" }, ...mine.map(modelRow));
		const $find = el("input", { type: "search", placeholder: "Find a model or provider", ariaLabel: "Find a model or provider" });
		$find.oninput = () => filter($rows, $find.value);
		return card(
			"Every model",
			el("p", { className: "mut", textContent: `${plural(mine.length, "model")} with a key. A model that is off is never used, also not by "auto". How strong a model is decides when "auto" takes it.` }),
			$find,
			$rows,
		);
	}

	function modelRow(model) {
		const { limits } = model;
		const text = [limits.rpm ? `${limits.rpm}/min` : "", limits.rpd ? `${fmt(limits.rpd)}/day` : "", limits.tpd ? `${fmt(limits.tpd)} tokens/day` : ""].filter(Boolean).join(" · ") || "no limits";
		const $edit = el("div");
		const path = `models/${model.id}`;
		const $size = el("select", { ariaLabel: `How strong ${model.name} is` }, ...[...new Set([...SIZES, model.size])].map((size) => el("option", { value: size, textContent: size })));
		$size.value = model.size;
		$size.onchange = () => change("PATCH", path, { size: $size.value }, "Saved.");
		return el(
			"div",
			{},
			el(
				"div",
				{ className: "split" },
				el("span", { textContent: `${model.name} · ${model.platform}` }),
				el("span", { className: "mut", textContent: model.enabled ? text : OFF[model.offReason] || "off" }),
			),
			manage
				? row(
						button(model.enabled ? "Turn off" : "Turn on", () => change("PATCH", path, { enabled: !model.enabled }, "Saved.")),
						button("Limits", () => limitsForm($edit, limits, path, "Empty or 0: no limit.")),
						$size,
					)
				: "",
			$edit,
		);
	}

	/** Opens under a key or a model; the button closes it again. */
	function limitsForm($edit, limits, path, note) {
		if ($edit.children.length) return $edit.replaceChildren();
		const boxes = [box(limits.rpm), box(limits.rpd), box(limits.tpd)];
		$edit.replaceChildren(
			el("p", { className: "small", textContent: note }),
			el("div", { className: "grid" }, field("Requests / minute", boxes[0]), field("Requests / day", boxes[1]), field("Tokens / day", boxes[2])),
			row(button("Save limits", () => {
				const [rpmLimit, rpdLimit, tpdLimit] = boxes.map(($box) => $box.value);
				change("PATCH", path, { rpmLimit, rpdLimit, tpdLimit }, "Limits saved.");
			}, "")),
		);
	}

	function filter($rows, text) {
		const wanted = text.trim().toLowerCase();
		for (const $row of $rows.children) $row.hidden = !$row.textContent.toLowerCase().includes(wanted);
	}

	async function checkAll() {
		say("Checking every key at its provider…", true);
		await change("POST", "check", null, "Checked.");
	}

	/** One change, then the page as ApiDoct sees it now. */
	async function change(method, path, body, done) {
		try {
			const answer = await api(method, `/v1/admin/gateway/${path}`, body);
			await render($root);
			say(answer.note || done);
			return true;
		} catch (error) {
			say(error.message);
			return false;
		}
	}
}
