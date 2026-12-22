import plainSchema from "mcp/schema";
import { describe, expect, it } from "vitest";

describe("the arguments of an outside tool", () => {
	it("lose what Gemini and small servers refuse", () => {
		const plain = plainSchema({
			$schema: "http://json-schema.org/draft-07/schema#",
			type: "object",
			additionalProperties: false,
			required: ["state", "gone"],
			properties: {
				state: { anyOf: [{ const: "open" }, { const: "closed" }] },
				limit: { type: ["integer", "null"], default: 10, exclusiveMinimum: 0 },
				kind: { const: "issue" },
				level: { enum: [1, 2, 3], type: "number" },
				tags: { type: "array" },
			},
		});
		expect(plain).toEqual({
			type: "object",
			required: ["state"],
			properties: {
				state: { type: "string", enum: ["open", "closed"] },
				limit: { type: "integer" },
				kind: { type: "string", enum: ["issue"] },
				level: { type: "number" },
				tags: { type: "array", items: { type: "string" } },
			},
		});
	});

	it("have their references filled in", () => {
		const plain = plainSchema({
			type: "object",
			$defs: {
				Person: {
					type: "object",
					properties: { name: { type: "string" } },
					required: ["name"],
				},
			},
			properties: {
				owner: { $ref: "#/$defs/Person", description: "Who" },
				other: { anyOf: [{ $ref: "#/$defs/Person" }, { type: "null" }] },
			},
		});
		const person = {
			type: "object",
			properties: { name: { type: "string" } },
			required: ["name"],
		};
		expect(plain.properties).toEqual({
			owner: { ...person, description: "Who" },
			other: person,
		});
	});

	it("end, also when a type contains itself", () => {
		const tree = {
			type: "object",
			properties: { children: { type: "array", items: { $ref: "#" } } },
		};
		expect(JSON.stringify(plainSchema(tree)).length).toBeLessThan(1000);
	});

	it.each([
		undefined,
		null,
		{},
		{ type: "object" },
		{ type: "string" },
		true,
	])("are an empty object when the server says nothing useful: %j", (schema) => {
		expect(plainSchema(schema)).toEqual({ type: "object", properties: {} });
	});
});
