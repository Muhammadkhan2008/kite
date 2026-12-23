// Markdown Table Formatter: aligns the columns of the table under the cursor.
import { activeView, replaceRange } from "builtins/editorUtils";
import toast from "components/toast";

const ID = "kite.tools.mdtable";
const ROW = /^\s*\|.*\|\s*$/;
const RULE_CELL = /^:?-+:?$/;

if (window.acode) {
	acode.setPluginInit(ID, () => {
		acode.addCommand({
			name: "kite-format-md-table",
			description: "Format Markdown table",
			requiresView: false,
			exec: formatAtCursor,
		});
	});
	acode.setPluginUnmount(ID, () => acode.removeCommand("kite-format-md-table"));
}

function formatAtCursor() {
	const view = activeView();
	if (!view) return;
	const { doc, selection } = view.state;
	const isRow = (number) =>
		number > 0 && number <= doc.lines && ROW.test(doc.line(number).text);
	let first = doc.lineAt(selection.main.head).number;
	let last = first;
	if (!isRow(first)) return toast("Put the cursor inside a Markdown table");
	while (isRow(first - 1)) first--;
	while (isRow(last + 1)) last++;
	const [{ from }, { to }] = [doc.line(first), doc.line(last)];
	const table = format(doc.sliceString(from, to).split("\n"));
	replaceRange(view, from, to, table.join("\n"));
}

function format(lines) {
	const rows = lines.map(cellsOf);
	const rule = rows[1]?.every((cell) => RULE_CELL.test(cell)) ? rows[1] : null;
	const columns = Math.max(...rows.map((row) => row.length));
	const widths = Array.from({ length: columns }, (_, column) =>
		rows.reduce(
			(width, row) =>
				row === rule ? width : Math.max(width, row[column]?.length || 0),
			3,
		),
	);
	return rows.map((row) => {
		const cells = widths.map((width, column) => {
			const cell = row[column] || "";
			if (row !== rule) return cell.padEnd(width);
			const start = cell.startsWith(":") ? ":" : "-";
			const end = cell.endsWith(":") ? ":" : "-";
			return start + "-".repeat(width - 2) + end;
		});
		return `| ${cells.join(" | ")} |`;
	});
}

/** A pipe behind a backslash belongs to the text of its cell. */
function cellsOf(line) {
	const inner = line.trim().slice(1).replace(/\|$/, "");
	return inner.split(/(?<!\\)\|/).map((cell) => cell.trim());
}
