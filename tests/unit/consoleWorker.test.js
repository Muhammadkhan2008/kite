import { readFileSync } from "node:fs";
import { beforeEach, expect, it } from "vitest";

const source = readFileSync("src/lib/consoleWorker.js", "utf8");
let sent;
let time;
let worker;

beforeEach(() => {
	sent = [];
	time = 0;
	worker = {
		TypeError,
		postMessage: (message) => sent.push(structuredClone(message)),
	};
	new Function("self", "performance", source)(worker, { now: () => time });
	// The worker runs a command in its own global scope, where console is this one.
	globalThis.out = worker.console;
});

const run = (code) => worker.onmessage({ data: { id: 1, code } });
const lines = () => sent.filter((it) => it.args).map((it) => it.args[0]);

it("shows every line of a program that writes a lot", () => {
	run("for (let i = 1; i <= 1000; i++) out.log(i)");
	expect(lines()).toHaveLength(1000);
	expect(sent.at(-1)).toMatchObject({ type: "result" });
});

it("says how many lines are left out", () => {
	run("for (let i = 1; i <= 6000; i++) out.log(i)");
	expect(lines()).toHaveLength(5001);
	expect(sent.at(-2)).toMatchObject({
		level: "warn",
		args: ["1000 more messages are not shown: there were too many at once."],
	});
	run("out.log('next')");
	expect(lines().at(-1)).toBe("next");
});

it("lets a program that goes on slowly write for ever", () => {
	run("for (let i = 1; i <= 5000; i++) out.log(i)");
	for (let i = 0; i < 300; i++) {
		time += 10;
		worker.console.log("tick");
	}
	expect(lines()).toHaveLength(5300);
});

it("sends errors as errors, and groups as groups", () => {
	run(`class HttpError extends Error { name = "HttpError" }
out.error("no", new TypeError("bad"), new HttpError("404"));
out.group("shop"); out.groupEnd();`);
	const [, type, http] = sent[0].args;
	expect(type).toBeInstanceOf(TypeError);
	expect(type.message).toBe("bad");
	expect(http.message).toBe("HttpError: 404");
	expect(sent[1]).toMatchObject({ action: "group", args: ["shop"] });
	expect(sent[2]).toMatchObject({ action: "groupEnd" });
});
