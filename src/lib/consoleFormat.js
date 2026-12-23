const MAX_ENTRIES = 8;
const MAX_TEXT = 100;
const MAX_ROWS = 100;
const VALUE = "Value";
/** What a style of %c may change: its text, not the place of the console. */
const STYLES =
	/^(background|border|color|display|font|line-height|margin|padding|text|white-space)/;

/**
 * Splits a message into its parts the way browsers do.
 * @param {any[]} args what the page gave to console.log
 * @returns {{parts: {text?: string, style?: string, value?: any}[], rest: any[]}}
 *  the parts of the first text, and the values that follow it
 */
export function formatMessage(args) {
	const [message, ...rest] = args;
	if (typeof message !== "string" || !rest.length) {
		return { parts: [], rest: args };
	}
	const parts = [];
	let style = "";
	let end = 0;
	const add = (text) => text && parts.push({ text, style });

	for (const { 0: match, index } of message.matchAll(/%[sdifoOc%]/g)) {
		// With no value left for it, the sign is text.
		if (match !== "%%" && !rest.length) continue;
		add(message.slice(end, index));
		end = index + 2;
		if (match === "%%") add("%");
		else if (match === "%c") style = String(rest.shift());
		else if (/o/i.test(match)) parts.push({ value: rest.shift() });
		else add(asText(match, rest.shift()));
	}
	add(message.slice(end));
	return { parts, rest };
}

/**
 * One line that says what a value is and what is in it.
 * @param {any} value
 * @param {boolean} [nested] inside another value: shorter, and texts in quotes
 * @returns {string}
 */
export function preview(value, nested = false) {
	try {
		return describe(value, nested);
	} catch {
		// Proxies and objects of other sites may refuse every question.
		return "Object";
	}
}

/**
 * The rows of console.table, the first one with the names of the columns.
 * @param {any} data
 * @returns {string[][]|null} null when there is nothing to make a table of
 */
export function tableOf(data) {
	if (!isObject(data)) return null;
	const rows = Object.entries(data).slice(0, MAX_ROWS);
	const columns = new Set(
		rows.flatMap(([, row]) => (isObject(row) ? Object.keys(row) : [VALUE])),
	);
	const cell = (row, column) => {
		if (!isObject(row)) return column === VALUE ? preview(row, true) : "";
		return column in row ? preview(row[column], true) : "";
	};
	return [
		["(index)", ...columns],
		...rows.map(([index, row]) => [
			index,
			...[...columns].map((column) => cell(row, column)),
		]),
	];
}

/** Gives an element the style of a %c. */
export function applyStyle($element, css) {
	const wanted = document.createElement("i").style;
	wanted.cssText = css;
	for (const name of Array.from(wanted)) {
		if (!STYLES.test(name)) continue;
		$element.style.setProperty(name, wanted.getPropertyValue(name));
	}
}

function asText(match, value) {
	if (match === "%s") return preview(value);
	if (typeof value === "symbol" || isObject(value)) return "NaN";
	return String(
		match === "%f" ? Number.parseFloat(value) : Number.parseInt(value),
	);
}

function describe(value, nested) {
	if (typeof value === "string") {
		return nested ? JSON.stringify(shorten(value)) : value;
	}
	if (typeof value === "bigint") return `${value}n`;
	if (typeof value === "function") return describeFunction(value);
	if (!isObject(value)) return String(value);

	// Not instanceof: a value may come from a frame, with other classes.
	const kind = Object.prototype.toString.call(value).slice(8, -1);
	if (/^(Error|DOMException|RegExp)$/.test(kind)) return String(value);
	if (kind === "Date") {
		return Number.isNaN(+value) ? "Invalid Date" : value.toISOString();
	}
	if (value.nodeType === 1) return describeElement(value);
	if (kind === "Map" || kind === "Set") {
		const inside = (it) =>
			kind === "Set"
				? preview(it, true)
				: `${preview(it[0], true)} => ${preview(it[1], true)}`;
		return entries(`${kind}(${value.size})`, "{}", value, inside, nested);
	}
	const { constructor } = value;
	const name = (typeof constructor === "function" && constructor.name) || kind;
	if (
		Array.isArray(value) ||
		(ArrayBuffer.isView(value) && value.length >= 0)
	) {
		const inside = (it) => preview(it, true);
		return entries(`${name}(${value.length})`, "[]", value, inside, nested);
	}
	const inside = (key) => {
		const getter = Object.getOwnPropertyDescriptor(value, key)?.get;
		return `${key}: ${getter ? "(...)" : preview(value[key], true)}`;
	};
	const title = name === "Object" ? "" : name;
	return entries(title, "{}", Object.keys(value), inside, nested);
}

function entries(title, [open, close], list, inside, nested) {
	const shown = [];
	for (const it of list) {
		if (nested || shown.length === MAX_ENTRIES) {
			shown.push("…");
			break;
		}
		shown.push(inside(it));
	}
	return `${title} ${open}${shown.join(", ")}${close}`.trim();
}

function describeFunction(value) {
	const source = Function.prototype.toString.call(value);
	if (/^class\b/.test(source)) return `class ${value.name}`.trim();
	return `ƒ ${value.name}()`;
}

function describeElement({ localName, id, classList }) {
	const classes = [...classList].map((it) => `.${it}`).join("");
	return `<${localName}${id ? `#${id}` : ""}${classes}>`;
}

function shorten(text) {
	return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text;
}

function isObject(value) {
	return value !== null && typeof value === "object";
}
