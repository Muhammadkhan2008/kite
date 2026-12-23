// @vitest-environment happy-dom
import { createRequire } from "node:module";
import tag from "html-tag-js";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

vi.mock("core-js/stable", () => ({}));
vi.mock("html-tag-js/dist/polyfill", () => ({}));
vi.mock("lib/polyfill", () => ({}));
vi.mock("utils/polyfill", () => ({ default() {} }));
vi.mock("styles/console.m.scss", () => ({ default: "" }));

const browser = globalThis.console;
const quiet = {};
for (const name of ["log", "warn", "error", "table", "group", "groupEnd"]) {
	quiet[name] = vi.fn();
}
for (const name of ["assert", "time", "timeEnd", "timeLog", "timeStamp"]) {
	quiet[name] = vi.fn();
}
quiet.clear = vi.fn();

beforeAll(async () => {
	createRequire(import.meta.url)("html-tag-js/polyfill");
	globalThis.tag = tag;
	globalThis.console = quiet;
	await import("lib/console");
	document.dispatchEvent(new Event("showconsole"));
});
afterAll(() => {
	globalThis.console = browser;
});
beforeEach(() => console.clear());

/** What the page's console shows, one text for each message. */
async function shown() {
	await new Promise((resolve) => requestAnimationFrame(resolve));
	return [...document.querySelectorAll("c-message")].map((it) =>
		[...it.children]
			.filter((child) => child.localName !== "c-stack")
			.map((child) => child.textContent)
			.join(" | "),
	);
}

it("shows styled texts and values as text", async () => {
	console.log("%cHello %s", "color: red", "<b>Ali</b>");
	console.log("found", null, [1, 2]);
	expect(await shown()).toEqual([
		"Hello <b>Ali</b>",
		"found | null | Array(2) [1, 2]",
	]);
});

it("never stops the script of the page", async () => {
	console.log(Object.create(null));
	console.log(Symbol("x"));
	console.timeEnd("never");
	console.time(1);
	console.timeEnd(1);
	console.timeStamp("x");
	console.log();
	const [empty, symbol, unknown, time, ...rest] = await shown();
	expect(empty).toBe("{}");
	expect(symbol).toBe("Symbol(x)");
	expect(unknown).toBe('Timer "never" does not exist');
	expect(time).toMatch(/^1: [\d.]+ ms$/);
	expect(rest).toEqual([]);
});

it("shows what went wrong, whatever was thrown", async () => {
	const failure = (error, message) =>
		Object.assign(new Event("error"), {
			error,
			message,
			filename: "http://localhost/app.js",
			lineno: 3,
			colno: 1,
		});
	window.dispatchEvent(failure("a text", "Uncaught a text"));
	window.dispatchEvent(failure(null, "Script error."));
	window.dispatchEvent(
		failure(new TypeError("bad"), "Uncaught TypeError: bad"),
	);
	window.dispatchEvent(
		Object.assign(new Event("unhandledrejection"), {
			reason: new Error("no internet"),
		}),
	);
	expect(await shown()).toEqual([
		"Uncaught a text",
		"Script error.",
		"TypeError: bad",
		"Uncaught (in promise) | Error: no internet",
	]);
	expect(document.querySelector("c-trace").textContent).toBe("app.js 3:1");
});

it("draws tables, and moves the messages of a group", async () => {
	console.table([{ a: 1 }, { a: 2 }]);
	console.group("shop");
	console.log("inside");
	console.groupEnd();
	console.log("outside");
	expect((await shown())[0]).toMatch(/^\(index\)a0112 \| Array\(2\)/);
	const [, , inside, outside] = document.querySelectorAll("c-message");
	expect(inside.style.paddingLeft).toBe("21px");
	expect(outside.style.paddingLeft).toBe("");
});
