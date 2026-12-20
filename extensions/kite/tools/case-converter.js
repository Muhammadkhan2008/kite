// Case Converter: camelCase, snake_case, kebab-case, PascalCase, Title Case and more.
(() => {
	const ID = "kite.tools.case";
	const words = (text) =>
		text
			.replace(/([a-z0-9])([A-Z])/g, "$1 $2")
			.replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
			.split(/[^A-Za-z0-9]+/)
			.filter(Boolean);
	const cap = (word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
	const CASES = [
		["camel", "camelCase", (w) => w.map((x, i) => (i ? cap(x) : x.toLowerCase())).join("")],
		["pascal", "PascalCase", (w) => w.map(cap).join("")],
		["snake", "snake_case", (w) => w.map((x) => x.toLowerCase()).join("_")],
		["constant", "CONSTANT_CASE", (w) => w.map((x) => x.toUpperCase()).join("_")],
		["kebab", "kebab-case", (w) => w.map((x) => x.toLowerCase()).join("-")],
		["title", "Title Case", (w) => w.map(cap).join(" ")],
		["upper", "UPPER CASE", null],
		["lower", "lower case", null],
	];
	function convert(text, id) {
		if (id === "upper") return text.toUpperCase();
		if (id === "lower") return text.toLowerCase();
		const entry = CASES.find(([key]) => key === id);
		return text.replace(/[A-Za-z0-9_\- ]+/g, (part) => {
			const lead = part.match(/^\s*/)[0];
			const tail = part.match(/\s*$/)[0];
			const list = words(part);
			return list.length ? lead + entry[2](list) + tail : part;
		});
	}
	if (!window.acode) return;
	acode.setPluginInit(ID, () => {
		acode.addCommand({
			name: "kite-change-case",
			description: "Change case…",
			async exec(view) {
				let { from, to, empty } = view.state.selection.main;
				if (empty) {
					const word = view.state.wordAt(from);
					if (!word) return false;
					({ from, to } = word);
				}
				const id = await acode.select("Change case", CASES.map(([key, label]) => [key, label]));
				if (!id) return false;
				const insert = convert(view.state.sliceDoc(from, to), id);
				view.dispatch({ changes: { from, to, insert }, selection: { anchor: from, head: from + insert.length } });
				return true;
			},
		});
	});
	acode.setPluginUnmount(ID, () => acode.removeCommand("kite-change-case"));
})();
