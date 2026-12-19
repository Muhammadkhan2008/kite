// Markdown Table Formatter: aligns the columns of the table under the cursor.
(() => {
	const ID = "kite.tools.mdtable";
	const isRow = (line) => /^\s*\|.*\|\s*$/.test(line);
	function format(lines) {
		const rows = lines.map((line) => line.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim()));
		const columns = Math.max(...rows.map((row) => row.length));
		const isRule = (row) => row.every((cell) => /^:?-+:?$/.test(cell));
		const widths = Array.from({ length: columns }, (_, i) =>
			Math.max(3, ...rows.filter((row) => !isRule(row)).map((row) => (row[i] || "").length)),
		);
		return rows.map((row) => {
			const cells = widths.map((width, i) => {
				const cell = row[i] || "";
				if (!isRule(row)) return cell.padEnd(width);
				const left = cell.startsWith(":");
				const right = cell.endsWith(":");
				return (left ? ":" : "-") + "-".repeat(width - 2) + (right ? ":" : "-");
			});
			return `| ${cells.join(" | ")} |`;
		});
	}
	if (!window.acode) return;
	acode.setPluginInit(ID, () => {
		acode.addCommand({
			name: "kite-format-md-table",
			description: "Format Markdown table",
			readOnly: false,
			exec(view) {
				const { doc } = view.state;
				const here = doc.lineAt(view.state.selection.main.head).number;
				if (!isRow(doc.line(here).text)) {
					window.toast?.("Put the cursor inside a Markdown table");
					return false;
				}
				let first = here;
				let last = here;
				while (first > 1 && isRow(doc.line(first - 1).text)) first--;
				while (last < doc.lines && isRow(doc.line(last + 1).text)) last++;
				const lines = [];
				for (let n = first; n <= last; n++) lines.push(doc.line(n).text);
				view.dispatch({ changes: { from: doc.line(first).from, to: doc.line(last).to, insert: format(lines).join("\n") } });
				return true;
			},
		});
	});
	acode.setPluginUnmount(ID, () => acode.removeCommand("kite-format-md-table"));
})();
