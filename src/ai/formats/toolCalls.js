const ID = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/**
 * An id every provider accepts: nine letters and digits, as Mistral wants.
 * @param {string} [from] gives the same id for the same text
 */
export function newCallId(from) {
	if (from === undefined) {
		const bytes = crypto.getRandomValues(new Uint8Array(9));
		return [...bytes].map((byte) => ID[byte % ID.length]).join("");
	}
	let id = "";
	let hash = 2166136261;
	for (let round = 0; id.length < 9; round++) {
		for (const char of `${round}${from}`) {
			hash = Math.imul(hash ^ char.codePointAt(0), 16777619) >>> 0;
		}
		id += ID[hash % ID.length];
	}
	return id;
}

/** @returns {object} the arguments, or `{unparsedArguments}` */
export function parseArgs(raw) {
	if (!raw) return {};
	if (typeof raw === "object") return raw;
	const value = looseJson(raw);
	// Some models encode their arguments twice.
	const args = typeof value === "string" ? looseJson(value) : value;
	return args && typeof args === "object" && !Array.isArray(args)
		? args
		: { unparsedArguments: raw };
}

/**
 * JSON the way small models write it: line breaks inside strings and commas
 * before a closing bracket.
 * @returns {any} undefined when it cannot be read
 */
export function looseJson(text) {
	try {
		return JSON.parse(text);
	} catch {
		// tried again below
	}
	const strings = /"(?:[^"\\]|\\[\s\S])*"/g;
	const repaired = text
		.replace(strings, (string) =>
			string
				.replace(/\r/g, "\\r")
				.replace(/\n/g, "\\n")
				.replace(/\t/g, "\\t")
				.replace(/\\'/g, "'"),
		)
		.replace(/("(?:[^"\\]|\\[\s\S])*")|,(\s*[}\]])/g, "$1$2");
	try {
		return JSON.parse(repaired);
	} catch {
		return undefined;
	}
}

/**
 * Makes calls safe to use: an id for each, once, and the tool's own name when
 * the model wrote "functions.read_file:0" or "Read_File".
 * @param {Array<{id?: string, name?: string, args: object}>} calls
 * @param {Array<{name: string}>} tools
 */
export function tidyCalls(calls, tools) {
	const used = new Set();
	return calls
		.filter((call) => call.name)
		.map((call) => {
			const id = call.id && !used.has(call.id) ? call.id : newCallId();
			used.add(id);
			return { ...call, id, name: toolName(call.name, tools) };
		});
}

/** @returns {string} the known tool a name means, or the name itself */
export function toolName(name, tools) {
	const known = (text) =>
		tools.find((tool) => tool.name.toLowerCase() === text.toLowerCase())?.name;
	const plain = String(name).trim().replace(/:\d+$/, "");
	return known(plain) || known(plain.split(/[.:/]/).pop()) || name;
}
