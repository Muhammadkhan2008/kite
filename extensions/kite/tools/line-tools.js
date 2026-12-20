// Line Tools: sort, reverse, shuffle, remove duplicates and empty lines.
(() => {
	const ID = "kite.tools.lines";
	const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
	const ACTIONS = [
		["sort", "Sort A→Z", (lines) => [...lines].sort(collator.compare)],
		["sort-desc", "Sort Z→A", (lines) => [...lines].sort(collator.compare).reverse()],
		["length", "Sort by length", (lines) => [...lines].sort((a, b) => a.length - b.length)],
		["reverse", "Reverse order", (lines) => [...lines].reverse()],
		["unique", "Remove duplicates", (lines) => [...new Set(lines)]],
		["empty", "Remove empty lines", (lines) => lines.filter((line) => line.trim())],
		["trim", "Trim trailing spaces", (lines) => lines.map((line) => line.replace(/\s+$/, ""))],
		[
			"shuffle",
			"Shuffle",
			(lines) => {
				const copy = [...lines];
				for (let i = copy.length - 1; i > 0; i--) {
					const j = Math.floor(Math.random() * (i + 1));
					[copy[i], copy[j]] = [copy[j], copy[i]];
				}
				return copy;
			},
		],
	];
	if (!window.acode) return;
	acode.setPluginInit(ID, () => {
		acode.addCommand({
			name: "kite-line-tools",
			description: "Lines: sort, unique, reverse…",
			async exec(view) {
				const { doc, selection } = view.state;
				const range = selection.main;
				const from = range.empty ? 0 : doc.lineAt(range.from).from;
				const to = range.empty ? doc.length : doc.lineAt(range.to).to;
				const id = await acode.select("Lines", ACTIONS.map(([key, label]) => [key, label]));
				const action = ACTIONS.find(([key]) => key === id);
				if (!action) return false;
				const lines = doc.sliceString(from, to).split("\n");
				const result = action[2](lines);
				view.dispatch({ changes: { from, to, insert: result.join("\n") } });
				window.toast?.(`${lines.length} → ${result.length} lines`);
				return true;
			},
		});
	});
	acode.setPluginUnmount(ID, () => acode.removeCommand("kite-line-tools"));
})();
