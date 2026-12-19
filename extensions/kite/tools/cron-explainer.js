// Cron Explainer: describes the selected cron expression in plain words.
(() => {
	const ID = "kite.tools.cron";
	const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
	const MONTHS = ["", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
	const ALIASES = { "@yearly": "0 0 1 1 *", "@annually": "0 0 1 1 *", "@monthly": "0 0 1 * *", "@weekly": "0 0 * * 0", "@daily": "0 0 * * *", "@midnight": "0 0 * * *", "@hourly": "0 * * * *" };
	function field(value, unit, names) {
		if (value === "*") return `every ${unit}`;
		const step = value.match(/^\*\/(\d+)$/);
		if (step) return `every ${step[1]} ${unit}s`;
		const label = (v) => (names ? names[Number(v)] || v : v);
		return value
			.split(",")
			.map((part) => {
				const range = part.match(/^(\d+)-(\d+)(?:\/(\d+))?$/);
				if (range) return `${label(range[1])} to ${label(range[2])}${range[3] ? ` every ${range[3]}` : ""}`;
				return label(part);
			})
			.join(", ");
	}
	function explain(expression) {
		const text = ALIASES[expression.trim()] || expression.trim();
		const parts = text.split(/\s+/);
		if (parts.length !== 5) return null;
		const [minute, hour, day, month, weekday] = parts;
		const time = /^\d+$/.test(minute) && /^\d+$/.test(hour) ? `At ${hour.padStart(2, "0")}:${minute.padStart(2, "0")}` : `Minute: ${field(minute, "minute")}; hour: ${field(hour, "hour")}`;
		const lines = [time];
		if (day !== "*") lines.push(`on day ${field(day, "day")} of the month`);
		if (month !== "*") lines.push(`in ${field(month, "month", MONTHS)}`);
		if (weekday !== "*") lines.push(`on ${field(weekday, "day", DAYS)}`);
		if (day === "*" && weekday === "*") lines.push("every day");
		return lines.join("<br>");
	}
	if (!window.acode) return;
	acode.setPluginInit(ID, () => {
		acode.addCommand({
			name: "kite-cron-explain",
			description: "Explain cron expression",
			exec(view) {
				const { from, to } = view.state.selection.main;
				const line = view.state.doc.lineAt(from);
				const selected = from === to ? line.text : view.state.sliceDoc(from, to);
				const candidate = (selected.trim().match(/^(@\w+|(\S+\s+){4}\S+)/) || [])[0] || "";
				const description = candidate && explain(candidate);
				if (!description) {
					window.toast?.("Select a cron expression like */15 9-17 * * 1-5");
					return false;
				}
				acode.alert(candidate, description);
				return true;
			},
		});
	});
	acode.setPluginUnmount(ID, () => acode.removeCommand("kite-cron-explain"));
})();
