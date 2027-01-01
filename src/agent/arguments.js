import { cutOffText } from "./context";

/** Longer arguments without an end were cut off, whatever the server says. */
const LONG = 4000;

/**
 * A tool call's arguments as the tool expects them. Small models leave some
 * out, send numbers as text or a JSON file as an object; running such a call
 * as it is could empty a file.
 * @param {import("./tools").AgentTool} tool
 * @param {object} given
 * @returns {{args: object, problem: string}} problem: what to tell the model
 */
export default function readArguments(tool, given = {}) {
	const text = given.unparsedArguments;
	if (text !== undefined) {
		const isCutOff = text.length > LONG && !text.trimEnd().endsWith("}");
		return {
			args: given,
			problem: isCutOff
				? cutOffText()
				: `Not run: the arguments of ${tool.name} were not valid JSON. Send the call again with valid JSON.`,
		};
	}
	const { properties = {}, required = [] } = tool.parameters || {};
	const args = { ...given };
	for (const [name, { type }] of Object.entries(properties)) {
		if (name in args) args[name] = convert(args[name], type);
	}
	const missing = required.filter((name) => args[name] == null);
	const verb = missing.length > 1 ? "are" : "is";
	return {
		args,
		problem: missing.length
			? `Not run: ${missing.join(", ")} ${verb} missing. Send ${tool.name} again with every required argument.`
			: "",
	};
}

function convert(value, type) {
	if (value == null) return value;
	if (type === "string" && typeof value !== "string") {
		return typeof value === "object"
			? JSON.stringify(value, null, 2)
			: String(value);
	}
	if (typeof value !== "string") return value;
	if (type === "boolean") return value.trim().toLowerCase() === "true";
	if ((type === "number" || type === "integer") && value.trim()) {
		const number = Number(value);
		return Number.isNaN(number) ? value : number;
	}
	return type === "array" || type === "object" ? fromJson(value, type) : value;
}

function fromJson(text, type) {
	try {
		const value = JSON.parse(text);
		const found = Array.isArray(value) ? "array" : typeof value;
		return value && found === type ? value : text;
	} catch {
		return text;
	}
}
