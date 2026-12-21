// File Stats: lines, words, characters and reading time for the file or the selection.
(() => {
	const ID = "kite.tools.stats";
	function stats(text) {
		// A final newline ends the last line; it does not start a new one
		// (same count as `wc -l` plus a last line without a newline).
		const lines = text ? text.replace(/\r?\n$/, "").split(/\r?\n/) : [];
		const words = (text.match(/[\p{L}\p{N}_'-]+/gu) || []).length;
		return {
			lines: lines.length,
			blank: lines.filter((line) => !line.trim()).length,
			comments: lines.filter((line) => /^\s*(\/\/|#|\/\*|\*|<!--|--)/.test(line)).length,
			words,
			chars: text.length,
			noSpace: text.replace(/\s/g, "").length,
			bytes: new Blob([text]).size,
			longest: Math.max(0, ...lines.map((line) => line.length)),
			minutes: Math.max(1, Math.round(words / 220)),
		};
	}
	const row = (label, value) =>
		`<tr><td style="padding:4px 12px 4px 0;color:var(--secondary-text-color)">${label}</td><td style="text-align:right"><b>${value.toLocaleString()}</b></td></tr>`;
	if (!window.acode) return;
	acode.setPluginInit(ID, () => {
		acode.addCommand({
			name: "kite-file-stats",
			description: "File stats: lines, words, characters",
			exec(view) {
				const { from, to, empty } = view.state.selection.main;
				const s = stats(empty ? view.state.doc.toString() : view.state.sliceDoc(from, to));
				const title = empty ? editorManager.activeFile?.filename || "File" : "Selection";
				acode.alert(
					title,
					`<table style="width:100%;border-collapse:collapse">${row("Lines", s.lines)}${row("Code lines", s.lines - s.blank - s.comments)}${row("Comment lines", s.comments)}${row("Blank lines", s.blank)}${row("Words", s.words)}${row("Characters", s.chars)}${row("Without spaces", s.noSpace)}${row("Size (bytes)", s.bytes)}${row("Longest line", s.longest)}${row("Reading time (min)", s.minutes)}</table>`,
				);
				return true;
			},
		});
	});
	acode.setPluginUnmount(ID, () => acode.removeCommand("kite-file-stats"));
})();
