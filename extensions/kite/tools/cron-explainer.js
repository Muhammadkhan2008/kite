// Cron Explainer: describes the cron expression on the current line in plain words.
import { activeView } from "builtins/editorUtils";
import toast from "components/toast";

const ID = "kite.tools.cron";
const DAYS =
	"Sunday Monday Tuesday Wednesday Thursday Friday Saturday Sunday".split(" ");
const MONTHS =
	" January February March April May June July August September October November December".split(
		" ",
	);
const ALIASES = {
	"@yearly": "0 0 1 1 *",
	"@annually": "0 0 1 1 *",
	"@monthly": "0 0 1 * *",
	"@weekly": "0 0 * * 0",
	"@daily": "0 0 * * *",
	"@midnight": "0 0 * * *",
	"@hourly": "0 * * * *",
};
const FIELDS = [
	{ unit: "minute", min: 0, max: 59 },
	{ unit: "hour", min: 0, max: 23 },
	{ unit: "day", min: 1, max: 31 },
	{ unit: "month", min: 1, max: 12, names: MONTHS },
	{ unit: "weekday", min: 0, max: 7, names: DAYS },
];

if (window.acode) {
	acode.setPluginInit(ID, () => {
		acode.addCommand({
			name: "kite-cron-explain",
			description: "Explain cron expression",
			requiresView: false,
			exec: show,
		});
	});
	acode.setPluginUnmount(ID, () => acode.removeCommand("kite-cron-explain"));
}

function show() {
	const view = activeView();
	if (!view) return;
	const { from, to, empty } = view.state.selection.main;
	const line = empty
		? view.state.doc.lineAt(from).text
		: view.state.sliceDoc(from, to);
	const expression = /^(@\w+|(\S+\s+){4}\S+)/.exec(line.trim())?.[0];
	const lines = expression && explain(expression);
	if (lines) acode.alert(expression, lines.join("<br>"));
	else toast("Select a cron expression like */15 9-17 * * 1-5");
}

/** @returns {string[]|null} null when it is not a cron expression */
function explain(expression) {
	const fields = (ALIASES[expression.toLowerCase()] || expression)
		.split(/\s+/)
		.map((text, index) => describe(text, FIELDS[index]));
	if (fields.length !== 5 || fields.includes(null)) return null;
	const [minute, hour, day, month, weekday] = fields;
	const lines = [];
	if (/^\d+$/.test(minute) && /^\d+$/.test(hour)) {
		lines.push(`At ${hour.padStart(2, "0")}:${minute.padStart(2, "0")}`);
	} else {
		lines.push(
			minute.startsWith("every") ? capital(minute) : `Minute ${minute}`,
		);
		if (hour.startsWith("every ")) lines.push(hour);
		else lines.push(`during hour${/^\d+$/.test(hour) ? "" : "s"} ${hour}`);
	}
	const steps = [day, weekday].some((it) => it.startsWith("every "));
	const days = [
		day !== "every day" && (steps ? day : `on day ${day} of the month`),
		weekday !== "every weekday" && `on ${weekday}`,
	].filter(Boolean);
	// Cron runs when either of the two fits, unless one of them is a */step.
	if (days.length) lines.push(days.join(steps ? " and " : " or "));
	if (month !== "every month") lines.push(`in ${month}`);
	if (!days.length) lines.push("every day");
	return lines;
}

function describe(text, { unit, min, max, names }) {
	const parts = text.split(",").map((part) => {
		const [, range, step] = /^([^/]+)(?:\/(\d+))?$/.exec(part) || [];
		if (!range || step === "0") return null;
		if (range === "*") {
			return Number(step || 1) === 1
				? `every ${unit}`
				: `every ${step} ${unit}s`;
		}
		const ends = range.split("-").map(value);
		if (ends.length > 2 || ends.includes(null)) return null;
		const label = ends.map((end) => names?.[end] || String(end)).join(" to ");
		return step ? `${label}, every ${step}` : label;
	});
	return parts.includes(null) ? null : parts.join(", ");

	function value(word) {
		const named = names?.findIndex(
			(name) => name && name.slice(0, 3).toLowerCase() === word.toLowerCase(),
		);
		const number = /^\d+$/.test(word) ? Number(word) : (named ?? -1);
		return number >= min && number <= max ? number : null;
	}
}

function capital(text) {
	return text[0].toUpperCase() + text.slice(1);
}
