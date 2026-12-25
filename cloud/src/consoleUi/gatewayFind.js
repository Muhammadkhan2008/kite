/**
 * "Find models" under a key: what its provider offers today. A model is added
 * only after it answered a question with this key.
 * @param {any} ui
 * @param {any} parts what the tab shares: refresh() and small builders
 */
export default function gatewayFindPart(ui, { refresh, filter, button, row }) {
	const { api, el, say, fmt, plural } = ui;
	return open;

	async function open($edit, key) {
		if ($edit.children.length) return $edit.replaceChildren();
		$edit.replaceChildren(el("p", { className: "mut", textContent: "Asking the provider for its models…" }));
		try {
			const { models } = await api("GET", `/v1/admin/gateway/keys/${key.id}/models`);
			$edit.replaceChildren(...list(key, models));
		} catch (error) {
			$edit.replaceChildren(el("p", { textContent: error.message }));
		}
	}

	function list(key, models) {
		const picked = new Set();
		const $rows = el("div", { className: "checks picks" }, ...models.map((model) => {
			const $tick = el("input", { type: "checkbox", checked: model.enabled, disabled: model.enabled });
			$tick.onchange = () => ($tick.checked ? picked.add(model) : picked.delete(model));
			const facts = [model.enabled ? "in use" : "", model.isFree ? "free" : "", model.context ? `${fmt(model.context)} tokens of context` : "", model.tools ? "" : "no tools: not for the agent"].filter(Boolean).join(" · ");
			return el("label", {}, $tick, ` ${model.id}${facts ? ` (${facts})` : ""}`);
		}));
		const $find = el("input", { type: "search", placeholder: "Find a model", ariaLabel: "Find a model of this provider" });
		$find.oninput = () => filter($rows, $find.value);
		const $result = el("div", { className: "mut" });
		const $add = button("Test and add the ticked ones", () => add(key, [...picked], $result, $add), "");
		return [
			el("p", { className: "small", textContent: `${plural(models.length, "chat model")} at this provider today. Some may cost money there: look at its prices first.` }),
			$find,
			$rows,
			row($add),
			$result,
		];
	}

	async function add(key, models, $result, $add) {
		if (!models.length) return say("Tick at least one model.");
		$add.disabled = true;
		$result.replaceChildren();
		for (const model of models) {
			const $line = el("p", { textContent: `${model.id}: asking…` });
			$result.append($line);
			try {
				const { note } = await api("POST", `/v1/admin/gateway/keys/${key.id}/models`, { model });
				$line.textContent = `${model.id}: ${note}`;
			} catch (error) {
				$line.textContent = `${model.id}: ${error.message}`;
			}
		}
		$result.append(row(button("Done", refresh)));
		$add.disabled = false;
	}
}
