import { quote } from "lib/alpine";

/** Shell text that goes into a command as it is. */
class Raw {
	constructor(text) {
		this.text = text;
	}
	toString() {
		return this.text;
	}
}

export const raw = (text) => new Raw(text);

/**
 * A shell command in which every value is one quoted word. A list becomes
 * several words, and a value that is missing leaves nothing behind. A
 * backslash in it is one for the shell.
 */
export function sh({ raw: parts }, ...values) {
	return raw(
		parts
			.map((part, index) => part + word(values[index]))
			.join("")
			.replace(/^\n+|\s+$/g, ""),
	);
}

/**
 * The start of what a command says, such as `-n 200` for lines. Behind a pipe
 * its failure would be lost.
 */
export const start = (command, size) =>
	sh`all=$(mktemp); ${command} > "$all"; code=$?; head ${raw(size)} "$all"; rm -f "$all"; exit $code`;

/** An option with its value, or nothing without a value: `-n 5`, `--x=5`. */
export function option(name, value) {
	if (value == null || value === "" || value === false) return raw("");
	if (value === true) return raw(name);
	return raw(`${name}${name.endsWith("=") ? "" : " "}${quote(String(value))}`);
}

/** Free text. */
export const text = (description, byDefault) =>
	param("string", "text", description, byDefault);

/** Words for the shell as they are: more arguments, or a whole command. */
export const shell = (description, byDefault) =>
	param("string", "shell", description, byDefault);

/** A file or folder. A read tool only takes the ones of the project. */
export const path = (description, byDefault) =>
	param("string", "path", description, byDefault);

export const paths = (description, byDefault) => ({
	...param("array", "paths", description, byDefault),
	items: { type: "string" },
});

/** A branch, a package, a container …: one word that is never an option. */
export const name = (description, byDefault) =>
	param("string", "name", description, byDefault);

export const names = (description, byDefault) => ({
	...param("array", "names", description, byDefault),
	items: { type: "string" },
});

export const num = (description, byDefault) =>
	param("integer", "num", description, byDefault);

export const flag = (description) =>
	param("boolean", "flag", description, false);

export const oneOf = (choices, description, byDefault) => ({
	...param("string", "oneOf", description, byDefault),
	enum: choices,
});

/** The same parameter, but the model may leave it out. */
export const maybe = (parameter) => ({ ...parameter, isOptional: true });

/**
 * @param {string} toolName
 * @param {string} description
 * @param {Record<string, object>} params made with the helpers above
 * @param {(args: object) => Raw|string} command
 * @param {{reads?: boolean, on?: "vm"|"phone", needs?: string, before?: string, timeout?: number, words?: string}} [options]
 * reads: it changes nothing and shows nothing secret, so nobody is asked. It
 * must not start code of the project: Python needs -I for that;
 * needs: the program it cannot do without; before: shell lines that prepare it; words: more words to find it by
 */
export function tool(toolName, description, params, command, options = {}) {
	return { name: toolName, description, params, command, ...options };
}

/**
 * The arguments with defaults, each checked for its kind.
 * @throws {Error} that tells the model what to change
 */
export function checkArguments(params, given) {
	const args = {};
	for (const [key, { kind, byDefault, enum: choices }] of Object.entries(
		params,
	)) {
		const value = given[key] ?? byDefault;
		if (value == null || value === "") continue;
		if (choices && !choices.includes(value)) {
			throw new Error(`${key} must be one of: ${choices.join(", ")}`);
		}
		args[key] = CHECKS[kind]?.(value, key) ?? value;
	}
	return args;
}

const CHECKS = {
	path: (value) => plainPath(value),
	paths: (value, key) => list(value, key).map(plainPath),
	name: plainName,
	names: (value, key) => list(value, key).map((it) => plainName(it, key)),
	num(value, key) {
		if (Number.isInteger(value)) return value;
		throw new Error(`${key} must be a whole number`);
	},
	text: String,
	shell: String,
};

/** So that a file "-rf" or "msl:x" is a file and never an option. */
function plainPath(value) {
	const clean = String(value);
	return /^(\/|\.\.?(\/|$))/.test(clean) ? clean : `./${clean}`;
}

function plainName(value, key) {
	const clean = String(value).trim();
	if (/^[^\s-]\S*$/.test(clean)) return clean;
	throw new Error(`${key} must be one word that does not start with "-"`);
}

function list(value, key) {
	const all = Array.isArray(value) ? value : [value];
	if (all.length) return all;
	throw new Error(`${key} is empty`);
}

function word(value) {
	if (value instanceof Raw) return value.text;
	if (Array.isArray(value)) return value.map(word).join(" ");
	if (value == null || value === false || value === "") return "";
	return quote(String(value));
}

function param(type, kind, description, byDefault) {
	return {
		type,
		kind,
		description:
			byDefault == null || byDefault === false
				? description
				: `${description}. Default ${byDefault}`,
		byDefault,
	};
}
