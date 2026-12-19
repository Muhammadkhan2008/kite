// Number Base Converter: shows the selected number in decimal, hex, binary
// and octal, and can replace it with any of them.
(() => {
	const ID = "kite.tools.numberbase";
	function parse(text) {
		const value = text.trim().replace(/_/g, "").toLowerCase();
		if (/^-?0x[0-9a-f]+$/.test(value)) return BigInt(value.replace("-", "")) * (value.startsWith("-") ? -1n : 1n);
		if (/^-?0b[01]+$/.test(value)) return BigInt(value.replace("-", "")) * (value.startsWith("-") ? -1n : 1n);
		if (/^-?0o[0-7]+$/.test(value)) return BigInt(value.replace("-", "")) * (value.startsWith("-") ? -1n : 1n);
		if (/^-?\d+$/.test(value)) return BigInt(value);
		return null;
	}
	function format(value, base, prefix) {
		const sign = value < 0n ? "-" : "";
		return sign + prefix + (value < 0n ? -value : value).toString(base);
	}
	if (!window.acode) return;
	acode.setPluginInit(ID, () => {
		acode.addCommand({
			name: "kite-number-base",
			description: "Convert number base",
			readOnly: false,
			async exec(view) {
				const { from, to } = view.state.selection.main;
				const value = parse(view.state.sliceDoc(from, to));
				if (value === null) {
					window.toast?.("Select a number like 255, 0xff, 0b1010 or 0o17");
					return false;
				}
				const options = [
					["dec", `Decimal  ${format(value, 10, "")}`],
					["hex", `Hex  ${format(value, 16, "0x")}`],
					["bin", `Binary  ${format(value, 2, "0b")}`],
					["oct", `Octal  ${format(value, 8, "0o")}`],
				];
				const choice = await acode.select("Replace with", options);
				const output = { dec: format(value, 10, ""), hex: format(value, 16, "0x"), bin: format(value, 2, "0b"), oct: format(value, 8, "0o") }[choice];
				if (output) view.dispatch({ changes: { from, to, insert: output } });
				return true;
			},
		});
	});
	acode.setPluginUnmount(ID, () => acode.removeCommand("kite-number-base"));
})();
