/** So many messages at once; after that, so many a second. */
const MAX_BURST = 5000;
const REFILL_PER_SECOND = 200;
const MAX_PROPERTIES = 100;
const MAX_DEPTH = 4;
const MAX_SNAPSHOT_VALUES = 500;

let activeCommandId = 0;
let allowance = MAX_BURST;
let refilledAt = 0;
let dropped = 0;
const counts = new Map();
const timers = new Map();

function snapshot(
	value,
	depth = 0,
	seen = new WeakSet(),
	budget = { remaining: MAX_SNAPSHOT_VALUES },
) {
	const type = typeof value;

	if (
		value === null ||
		["boolean", "number", "string", "undefined"].includes(type)
	) {
		return value;
	}
	if (type === "bigint") return `${value}n`;
	if (type === "symbol") return value.toString();
	if (type === "function")
		return `[Function${value.name ? `: ${value.name}` : ""}]`;
	if (budget.remaining-- <= 0) return "[Truncated]";
	if (value instanceof Error) return cloneableError(value);
	if (value instanceof Date) return value.toISOString();
	if (value instanceof RegExp) return value.toString();
	if (value instanceof Promise) return "Promise { <pending> }";
	if (depth >= MAX_DEPTH) return `[${value.constructor?.name || "Object"}]`;
	if (seen.has(value)) return "[Circular]";

	seen.add(value);
	if (Array.isArray(value)) {
		const result = value
			.slice(0, MAX_PROPERTIES)
			.map((item) => snapshot(item, depth + 1, seen, budget));
		if (value.length > MAX_PROPERTIES) result.push("…");
		return result;
	}

	const result = {};
	let keys;
	try {
		keys = Reflect.ownKeys(value).slice(0, MAX_PROPERTIES);
	} catch (error) {
		return `[Uninspectable: ${error.message}]`;
	}

	for (const key of keys) {
		const outputKey = typeof key === "symbol" ? key.toString() : key;
		try {
			result[outputKey] = snapshot(value[key], depth + 1, seen, budget);
		} catch (error) {
			result[outputKey] = `[Thrown: ${error.message}]`;
		}
	}
	if (Reflect.ownKeys(value).length > MAX_PROPERTIES) result["…"] = "…";
	return result;
}

function snapshotError(error) {
	return {
		name: error?.name || "Error",
		message: error?.message || String(error),
		stack: error?.stack || "",
	};
}

/** An error that keeps its class, name and stack on the way to the page. */
function cloneableError(error) {
	const { name, message, stack } = snapshotError(error);
	const Kind = self[name]?.prototype instanceof Error ? self[name] : Error;
	const known = Kind !== Error || name === "Error";
	const copy = new Kind(known ? message : `${name}: ${message}`);
	copy.stack = stack;
	return copy;
}

function emitMessage(message) {
	const now = performance.now();
	const refill = ((now - refilledAt) / 1000) * REFILL_PER_SECOND;
	allowance = Math.min(MAX_BURST, allowance + refill);
	refilledAt = now;

	if (allowance < 1) {
		dropped++;
		return;
	}
	reportDropped();
	allowance--;
	post(message);
}

/** The page cannot show endless output, but the user has to know. */
function reportDropped() {
	if (!dropped) return;
	const text = `${dropped} more messages are not shown: there were too many at once.`;
	dropped = 0;
	post({ level: "warn", args: [text] });
}

function post(message) {
	self.postMessage({ type: "console", id: activeCommandId, ...message });
}

function emit(level, args) {
	emitMessage({
		level,
		args: args.map((value) => snapshot(value)),
	});
}

function emitGroup(args) {
	emitMessage({ action: "group", args: args.map((value) => snapshot(value)) });
}

self.console = {
	assert(condition, ...args) {
		if (!condition) emit("error", args.length ? args : ["Assertion failed"]);
	},
	clear() {
		emitMessage({ action: "clear" });
	},
	count(label = "default") {
		const value = (counts.get(label) || 0) + 1;
		counts.set(label, value);
		emit("log", [`${label}: ${value}`]);
	},
	countReset(label = "default") {
		counts.delete(label);
	},
	debug: (...args) => emit("log", args),
	dir: (...args) => emit("log", args),
	dirxml: (...args) => emit("log", args),
	error: (...args) => emit("error", args),
	group: (...args) => emitGroup(args),
	groupCollapsed: (...args) => emitGroup(args),
	groupEnd() {
		emitMessage({ action: "groupEnd" });
	},
	info: (...args) => emit("info", args),
	log: (...args) => emit("log", args),
	table: (...args) => emit("table", args),
	time(label = "default") {
		timers.set(label, performance.now());
	},
	timeEnd(label = "default") {
		if (!timers.has(label)) return emit("warn", [`No such label: ${label}`]);
		emit("log", [
			`${label}: ${(performance.now() - timers.get(label)).toFixed(2)}ms`,
		]);
		timers.delete(label);
	},
	timeLog(label = "default") {
		if (!timers.has(label)) return emit("warn", [`No such label: ${label}`]);
		emit("log", [
			`${label}: ${(performance.now() - timers.get(label)).toFixed(2)}ms`,
		]);
	},
	trace(...args) {
		emit("trace", [...args, new Error().stack]);
	},
	warn: (...args) => emit("warn", args),
};

self.onmessage = ({ data: { id, code } }) => {
	activeCommandId = id;
	allowance = MAX_BURST;
	refilledAt = performance.now();

	try {
		// Intentional: this local REPL runs the command in its isolated worker.
		// codeql[js/code-injection]
		const value = (0, eval)(code);
		reportDropped();
		self.postMessage({ type: "result", id, value: snapshot(value) });
	} catch (error) {
		reportDropped();
		self.postMessage({ type: "error", id, error: snapshotError(error) });
	}
};
