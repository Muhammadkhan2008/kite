import tidySuggestion from "ai/tidySuggestion";
import { describe, expect, it } from "vitest";

const tidy = (reply, before = "const a = 1;\n", after = "") =>
	tidySuggestion(reply, before, after);

describe("AI suggestion text", () => {
	it("keeps the exact spaces inside the marks", () => {
		expect(tidy("<insert> b = 2;</insert>")).toBe(" b = 2;");
		expect(tidy("Sure!\n<insert>\tx();\n\ty();\n</insert> Done.")).toBe(
			"\tx();\n\ty();",
		);
	});

	it("reads answers without marks: code yes, talk no", () => {
		expect(tidy("```js\nx();\n```")).toBe("x();");
		expect(tidy("x();")).toBe("x();");
		expect(tidy("The code is complete.")).toBe("");
		expect(tidy("Nothing is missing here.")).toBe("");
	});

	it("leaves the model's thoughts out, also unfinished ones", () => {
		expect(tidy("<think>maybe <insert>no</insert></think><insert>y();")).toBe(
			"y();",
		);
		expect(tidy("<think>still <insert>thinking")).toBe("");
	});

	it("does not repeat what was typed", () => {
		expect(tidy("<insert>console.log(a);</insert>", "\tcon")).toBe(
			"sole.log(a);",
		);
		expect(
			tidy("<insert>return a + b;</insert>", "function add() {\n\treturn a"),
		).toBe(" + b;");
		expect(tidy("<insert>\treturn 1;</insert>", "function one() {\n\t")).toBe(
			"return 1;",
		);
	});

	it("does not close again what is closed after the cursor", () => {
		expect(tidy('<insert>"hi")</insert>', "log(", ")")).toBe('"hi"');
		expect(tidy('<insert>hi"</insert>', 'log("', '")')).toBe("hi");
		expect(tidy("<insert>return 1;\n}</insert>", "f() {\n\t", "\n}\n")).toBe(
			"return 1;",
		);
		expect(tidy("<insert>now()</insert>", "log(", ")")).toBe("now()");
		expect(
			tidy("<insert>if (a) {\n\tb();\n}</insert>", "f() {\n", "\n}\n"),
		).toBe("if (a) {\n\tb();\n}");
	});

	it("is never longer than twelve lines, and nothing when it is blank", () => {
		const lines = Array.from({ length: 30 }, (_, i) => `x(${i});`).join("\n");
		expect(tidy(`<insert>${lines}</insert>`).split("\n")).toHaveLength(12);
		expect(tidy("<insert>\n  \n</insert>")).toBe("");
	});
});
