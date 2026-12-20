// JSON Tools: pretty-print, minify, validate and sort keys of the selection or file.
(() => {
	const ID = "kite.tools.json";
	const COMMANDS = [
		["kite-json-pretty", "JSON: Pretty print", (data) => JSON.stringify(data, null, 2)],
		["kite-json-minify", "JSON: Minify", (data) => JSON.stringify(data)],
		["kite-json-sort", "JSON: Sort keys", (data) => JSON.stringify(sortKeys(data), null, 2)],
	];
	function sortKeys(value) {
		if (Array.isArray(value)) return value.map(sortKeys);
		if (!value || typeof value !== "object") return value;
		return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortKeys(value[key])]));
	}
	function range(view) {
		const { from, to, empty } = view.state.selection.main;
		return empty ? { from: 0, to: view.state.doc.length } : { from, to };
	}
	function parse(text) {
		try {
			return { data: JSON.parse(text) };
		} catch (error) {
			const at = /position (\d+)/.exec(error.message);
			if (!at) return { error: error.message };
			const before = text.slice(0, Number(at[1]));
			const line = before.split("\n").length;
			return { error: `${error.message.replace(/ in JSON at position \d+.*/, "")} (line ${line})` };
		}
	}
	if (!window.acode) return;
	acode.setPluginInit(ID, () => {
		for (const [name, description, transform] of COMMANDS) {
			acode.addCommand({
				name,
				description,
				exec(view) {
					const { from, to } = range(view);
					const { data, error } = parse(view.state.sliceDoc(from, to));
					if (error) {
						window.toast?.(`Invalid JSON: ${error}`);
						return false;
					}
					view.dispatch({ changes: { from, to, insert: transform(data) } });
					return true;
				},
			});
		}
		acode.addCommand({
			name: "kite-json-validate",
			description: "JSON: Validate",
			exec(view) {
				const { from, to } = range(view);
				const { error } = parse(view.state.sliceDoc(from, to));
				window.toast?.(error ? `Invalid JSON: ${error}` : "Valid JSON ✓");
				return true;
			},
		});
	});
	acode.setPluginUnmount(ID, () => {
		for (const [name] of COMMANDS) acode.removeCommand(name);
		acode.removeCommand("kite-json-validate");
	});
})();
