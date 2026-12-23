import { parse } from "acorn";
import { load } from "js-yaml";
import helpers from "utils/helpers";

/**
 * Reads the text of a project's Prettier settings. JavaScript is read, never
 * run: a project someone opens must not get to run code in Kite.
 * @param {string} name name of the file
 * @param {string} text
 * @returns {object|null} null when a package.json has no such settings
 */
export default function parsePrettierConfig(name, text) {
	if (name === "package.json") {
		const settings = helpers.parseJSON(text)?.prettier;
		if (settings === undefined) return null;
		text = JSON.stringify(settings);
	}
	const config = text.trim() ? read(name, text) : {};
	if (config && typeof config === "object") return config;
	throw new Error(`Kite cannot read ${name}. Its settings are not used.`);
}

function read(name, text) {
	try {
		if (/\.[cm]?js$/.test(name)) return extractConfigFromProgram(text);
		if (text.trim().startsWith("{")) {
			return helpers.parseJSON(text) || parseSafeExpression(text.trim());
		}
		return load(text);
	} catch {
		return null;
	}
}

function extractConfigFromProgram(source) {
	const ast = parseProgram(source);
	const scope = new Map();

	for (const statement of ast.body) {
		const declared = readVariableDeclaration(statement, scope);
		if (declared) {
			for (const [name, value] of declared) {
				scope.set(name, value);
			}
			continue;
		}

		const exported = readCommonJsExport(statement, scope);
		if (exported !== undefined) return exported;

		const esmExported = readEsmExport(statement, scope);
		if (esmExported !== undefined) return esmExported;
	}

	return null;
}

function parseProgram(source) {
	try {
		return parse(source, {
			ecmaVersion: "latest",
			sourceType: "module",
			allowHashBang: true,
		});
	} catch (_) {
		return parse(source, {
			ecmaVersion: "latest",
			sourceType: "script",
			allowHashBang: true,
		});
	}
}

function parseSafeExpression(text) {
	const wrapped = `(${text})`;
	const ast = parse(wrapped, {
		ecmaVersion: "latest",
		sourceType: "module",
		allowHashBang: true,
	});
	const statement = ast.body[0];
	if (statement?.type !== "ExpressionStatement") return null;
	return evaluateNode(statement.expression, new Map());
}

function readVariableDeclaration(statement, scope) {
	if (statement?.type !== "VariableDeclaration") return null;
	const values = new Map();
	const lookupScope = new Map(scope);

	for (const decl of statement.declarations || []) {
		if (!decl || decl.type !== "VariableDeclarator") continue;
		if (decl.id?.type !== "Identifier") continue;
		if (!decl.init) continue;
		try {
			const value = evaluateNode(decl.init, lookupScope);
			values.set(decl.id.name, value);
			lookupScope.set(decl.id.name, value);
		} catch (_) {
			// Ignore unsupported declarations
		}
	}

	return values.size ? values : null;
}

function readCommonJsExport(statement, scope) {
	if (statement?.type !== "ExpressionStatement") return undefined;
	const expr = statement.expression;
	if (expr?.type !== "AssignmentExpression" || expr.operator !== "=") {
		return undefined;
	}

	if (!isModuleExports(expr.left)) return undefined;
	return evaluateNode(expr.right, scope);
}

function readEsmExport(statement, scope) {
	if (statement?.type !== "ExportDefaultDeclaration") return undefined;
	return evaluateNode(statement.declaration, scope);
}

function isModuleExports(node) {
	return (
		node?.type === "MemberExpression" &&
		!node.computed &&
		node.object?.type === "Identifier" &&
		node.object.name === "module" &&
		node.property?.type === "Identifier" &&
		node.property.name === "exports"
	);
}

function evaluateNode(node, scope) {
	if (!node) return null;

	switch (node.type) {
		case "ObjectExpression":
			return evaluateObjectExpression(node, scope);
		case "ArrayExpression":
			return node.elements.map((entry) => evaluateNode(entry, scope));
		case "Literal":
			return node.value;
		case "TemplateLiteral":
			if (node.expressions.length) {
				throw new Error("Template expressions are not supported");
			}
			return node.quasis.map((part) => part.value.cooked ?? "").join("");
		case "Identifier":
			if (scope.has(node.name)) return scope.get(node.name);
			if (node.name === "undefined") return undefined;
			throw new Error(`Unsupported identifier: ${node.name}`);
		case "UnaryExpression":
			return evaluateUnaryExpression(node, scope);
		default:
			throw new Error(`Unsupported node type: ${node.type}`);
	}
}

function evaluateObjectExpression(node, scope) {
	const output = {};
	for (const property of node.properties || []) {
		if (!property || property.type !== "Property") {
			throw new Error("Unsupported object property");
		}
		if (property.kind !== "init" || property.method || property.shorthand) {
			throw new Error("Unsupported object property kind");
		}
		const key = property.computed
			? evaluateNode(property.key, scope)
			: getPropertyKey(property.key);
		const normalizedKey =
			typeof key === "string" || typeof key === "number" ? String(key) : null;
		if (!normalizedKey) {
			throw new Error("Unsupported object key");
		}
		output[normalizedKey] = evaluateNode(property.value, scope);
	}
	return output;
}

function getPropertyKey(node) {
	if (node?.type === "Identifier") return node.name;
	if (node?.type === "Literal") return node.value;
	throw new Error("Unsupported property key");
}

function evaluateUnaryExpression(node, scope) {
	const value = evaluateNode(node.argument, scope);
	switch (node.operator) {
		case "+":
			return +value;
		case "-":
			return -value;
		case "!":
			return !value;
		default:
			throw new Error(`Unsupported unary operator: ${node.operator}`);
	}
}
