/**
 * The button that asks a provider for its models and the list to pick from.
 * Ticks and the text box with the names always say the same.
 * @param {any} ui
 * @returns {(source: () => {id?: string, baseUrl: string, key: string}, $names: HTMLTextAreaElement) => HTMLElement}
 */
export default function modelPickerPart({ api, el }) {
	const MANY = 12;
	return function picker(source, $names) {
		const $note = el("span", { className: "mut" });
		const $list = el("div");
		const $load = el("button", { type: "button", className: "plain", textContent: "Load models", onclick: load });
		return el("div", { className: "row2" }, el("div", { className: "row" }, $load, $note), $list);

		async function load() {
			$load.disabled = true;
			$note.textContent = "Asking the provider…";
			$list.replaceChildren();
			try {
				const { models } = await api("POST", "/v1/admin/provider-models", source());
				$note.textContent = `${models.length} models. Tick the ones users may pick.`;
				show(models);
			} catch (error) {
				$note.textContent = error.message;
			}
			$load.disabled = false;
		}

		function show(models) {
			const $rows = el("div", { className: "checks picks" }, ...models.map(row));
			const $find = el("input", { type: "search", placeholder: "Find a model", ariaLabel: "Find a model" });
			$find.oninput = () => {
				const wanted = $find.value.trim().toLowerCase();
				for (const $row of $rows.children) $row.hidden = !$row.textContent.toLowerCase().includes(wanted);
			};
			$list.replaceChildren(...(models.length > MANY ? [$find] : []), $rows);
		}

		function row(id) {
			const $tick = el("input", { type: "checkbox", checked: lines().some((line) => upstreamOf(line) === id) });
			$tick.onchange = () => {
				const others = lines().filter((line) => upstreamOf(line) !== id);
				// Gemini's list says "models/…"; users need not see that.
				const name = id.replace(/^models\//, "");
				$names.value = [...others, ...($tick.checked ? [name === id ? id : `${name} = ${id}`] : [])].join("\n");
			};
			return el("label", {}, $tick, ` ${id}`);
		}

		function lines() {
			return $names.value.split(/[\n,]+/).map((line) => line.trim()).filter(Boolean);
		}

		function upstreamOf(line) {
			return line.split("=").at(-1).trim();
		}
	};
}
