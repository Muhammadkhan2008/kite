// CSS Unit Converter: converts px values to rem and back in the selection.
(() => {
	const ID = "kite.tools.cssunits";
	const KEY = "kite.cssunits.base";
	const base = () => Number(localStorage.getItem(KEY)) || 16;
	const round = (n) => Number.parseFloat(n.toFixed(4)).toString();
	const commands = {
		"kite-px-to-rem": ["Convert px to rem", (text) => text.replace(/(-?\d*\.?\d+)px\b/g, (_, n) => `${round(Number(n) / base())}rem`)],
		"kite-rem-to-px": ["Convert rem to px", (text) => text.replace(/(-?\d*\.?\d+)rem\b/g, (_, n) => `${round(Number(n) * base())}px`)],
	};
	if (!window.acode) return;
	acode.setPluginInit(ID, () => {
		for (const [name, [description, convert]] of Object.entries(commands)) {
			acode.addCommand({
				name,
				description,
				readOnly: false,
				exec(view) {
					const main = view.state.selection.main;
					const from = main.empty ? 0 : main.from;
					const to = main.empty ? view.state.doc.length : main.to;
					const before = view.state.sliceDoc(from, to);
					const after = convert(before);
					if (after === before) {
						window.toast?.("No values to convert");
						return true;
					}
					view.dispatch({ changes: { from, to, insert: after } });
					return true;
				},
			});
		}
		acode.addCommand({
			name: "kite-css-base-size",
			description: "Set rem base size",
			requiresView: false,
			async exec() {
				const value = await acode.prompt("Root font size in px", String(base()), "number");
				if (Number(value) > 0) localStorage.setItem(KEY, String(Number(value)));
			},
		});
	});
	acode.setPluginUnmount(ID, () => {
		for (const name of [...Object.keys(commands), "kite-css-base-size"]) acode.removeCommand(name);
	});
})();
