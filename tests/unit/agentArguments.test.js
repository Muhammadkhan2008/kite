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
