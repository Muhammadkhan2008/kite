// Number Base Converter: shows the selected number in decimal, hex, binary
// and octal, and can replace it with any of them.
import { activeView, replaceRange } from "builtins/editorUtils";
import toast from "components/toast";

const ID = "kite.tools.numberbase";
const NUMBER = /^(-?)(0x[\da-f]+|0b[01]+|0o[0-7]+|\d+)$/;
const BASES = [
	["Decimal", 10, ""],
	["Hex", 16, "0x"],
	["Binary", 2, "0b"],
	["Octal", 8, "0o"],
];

if (window.acode) {
	acode.setPluginInit(ID, () => {
		acode.addCommand({
			name: "kite-number-base",
			description: "Convert number base",
			requiresView: false,
			exec: convert,
		});
	});
	acode.setPluginUnmount(ID, () => acode.removeCommand("kite-number-base"));
}

async function convert() {
	const view = activeView();
	if (!view) return;
	const { from, to } = view.state.selection.main;
	const text = view.state.sliceDoc(from, to).trim().replace(/_/g, "");
	const [, sign, digits] = NUMBER.exec(text.toLowerCase()) || [];
	if (!digits) return toast("Select a number like 255, 0xff, 0b1010 or 0o17");
	const written = BASES.map(([label, base, prefix]) => [
		`${sign}${prefix}${BigInt(digits).toString(base)}`,
		label,
	]);
	const choice = await acode.select(
		"Replace with",
		written.map(([number, label]) => [number, `${label}  ${number}`]),
	);
	if (choice) replaceRange(view, from, to, choice);
}
