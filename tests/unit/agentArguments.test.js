import readArguments from "agent/arguments";
import { expect, it } from "vitest";

const tool = {
	name: "write_file",
	parameters: {
		type: "object",
		properties: {
			path: { type: "string" },
			content: { type: "string" },
			line: { type: "number" },
			regex: { type: "boolean" },
			steps: { type: "array" },
		},
		required: ["path", "content"],
	},
};
const read = (args) => readArguments(tool, args);

it("does not run a call without an argument it needs, so no file is emptied", () => {
	const { problem } = read({ path: "a.js" });
	expect(problem).toContain("content is missing");
	expect(read({}).problem).toContain("path, content are missing");
	expect(read({ path: "a.js", content: "" }).problem).toBe("");
});

it("tells the model when its arguments were not JSON", () => {
	expect(read({ unparsedArguments: '{"path": "a.js' }).problem).toContain(
		"not valid JSON",
	);
});

it("tells the model to write a long file in parts when its end is missing", () => {
	const long = `{"path": "a.js", "content": "${"x".repeat(5000)}`;
	expect(read({ unparsedArguments: long }).problem).toContain("several parts");
	expect(read({ unparsedArguments: `${long}" "}` }).problem).toContain(
		"not valid JSON",
	);
});

it("reads the numbers and objects outside tools ask for", () => {
	const outside = {
		name: "mcp_db_add",
		parameters: {
			properties: { count: { type: "integer" }, row: { type: "object" } },
		},
	};
	const given = { count: "3", row: '{"name": "a"}' };
	expect(readArguments(outside, given).args).toEqual({
		count: 3,
		row: { name: "a" },
	});
	expect(readArguments(outside, { row: "[1]" }).args).toEqual({ row: "[1]" });
});

it("reads what small models send instead of the right type", () => {
	const { args, problem } = read({
		path: "package.json",
		content: { name: "app" },
		line: "12",
		regex: "false",
		steps: '[{"text": "one"}]',
		extra: "kept",
	});
	expect(problem).toBe("");
	expect(args).toEqual({
		path: "package.json",
		content: '{\n  "name": "app"\n}',
		line: 12,
		regex: false,
		steps: [{ text: "one" }],
		extra: "kept",
	});
});
