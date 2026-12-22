/** What every provider's tool format understands. */
const KEPT = [
	"description",
	"enum",
	"format",
	"items",
	"maximum",
	"minimum",
	"required",
];
const LONGEST_TEXT = 500;
const DEEPEST = 6;

/**
 * An outside tool's arguments in plain JSON Schema. Servers send references,
 * "const" and lists of types, and one tool like that makes Gemini and small
 * servers refuse the whole request.
 * @param {object} [schema]
 */
export default function plainSchema(schema) {
	const plain = simplify(schema, schema, 0);
	if (plain.type === "object" && plain.properties) return plain;
	return { type: "object", properties: {} };
}

function simplify(given, root, depth) {
	const schema = resolve(given, root);
	if (depth > DEEPEST) return { type: typeOf(schema) || "string" };
	const choices = (schema.anyOf || schema.oneOf || [])
		.map((it) => resolve(it, root))
		.filter((it) => it.type !== "null");
	if (choices.length) {
		// A choice of single values is a list of values.
		const values = choices.map((it) => it.const);
		const chosen = values.every((it) => it !== undefined)
			? { type: typeof values[0], enum: values }
			: choices[0];
		return simplify(
			{ ...chosen, ...pick(schema, ["description"]) },
			root,
			depth + 1,
		);
	}
	const merged = Object.assign(
		{},
		...(schema.allOf || []).map((it) => resolve(it, root)),
		schema,
	);
	const plain = pick(merged, KEPT);
	const type = typeOf(merged);
	if (type) plain.type = type;
	if (merged.const !== undefined) plain.enum = [merged.const];
	// Gemini takes lists of texts only.
	if (plain.enum && !plain.enum.every((it) => typeof it === "string")) {
		delete plain.enum;
	}
	if (plain.description) {
		plain.description = String(plain.description).slice(0, LONGEST_TEXT);
	}
	if (type === "array") {
		plain.items = simplify(merged.items || {}, root, depth + 1);
		plain.items.type ||= "string";
	} else delete plain.items;
	if (type !== "object") {
		delete plain.required;
		return plain;
	}
	const properties = Object.entries(merged.properties || {});
	plain.properties = Object.fromEntries(
		properties.map(([name, it]) => [name, simplify(it, root, depth + 1)]),
	);
	const required = [merged.required || []]
		.flat()
		.filter((name) => name in plain.properties);
	if (required.length) plain.required = required;
	else delete plain.required;
	return plain;
}

/** Follows "#/$defs/Name" inside the same schema. */
function resolve(schema, root) {
	let found = schema;
	for (let hops = 0; found?.$ref && hops < DEEPEST; hops++) {
		const path = String(found.$ref).split("/").slice(1);
		const { $ref, ...rest } = found;
		const target = path.reduce((it, name) => it?.[decode(name)], root);
		found = { ...target, ...rest };
	}
	return found && typeof found === "object" ? found : {};
}

function decode(name) {
	return name.replaceAll("~1", "/").replaceAll("~0", "~");
}

function typeOf(schema) {
	const { type, properties, items, enum: values = [] } = schema;
	const named = [type].flat().find((it) => it && it !== "null");
	if (named) return named;
	if (properties) return "object";
	if (items) return "array";
	const [example] = [schema.const, ...values].filter((it) => it != null);
	return example === undefined ? "" : typeof example;
}

function pick(from, names) {
	return Object.fromEntries(
		names
			.filter((name) => from[name] != null)
			.map((name) => [name, from[name]]),
	);
}
