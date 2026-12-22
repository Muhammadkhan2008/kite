// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("cm/editorReadOnly", () => ({ focusEditorIfEditable: vi.fn() }));
vi.mock("handlers/keyboard", () => ({
	default: { on: vi.fn(), off: vi.fn() },
}));
vi.mock("lib/actionStack", () => ({
	default: { push: vi.fn(), remove: vi.fn() },
}));
vi.mock("lib/restoreTheme", () => ({ default: vi.fn() }));

describe("the list under a search field", () => {
	let palette;
	const mask = () => document.querySelector(".mask");
	const rows = () =>
		[...document.querySelectorAll("#hints li")].map((it) => it.textContent);

	beforeEach(async () => {
		vi.resetModules();
		document.body.innerHTML = "";
		globalThis.app = document.body;
		globalThis.strings = { "loading...": "Loading" };
		globalThis.editorManager = { activeFile: {}, editor: {} };
		globalThis.tag = (await import("html-tag-js")).default;
		// What the app gets from html-tag-js's polyfill.
		HTMLElement.prototype.get = function (selector) {
			return this.querySelector(selector);
		};
		Object.defineProperty(HTMLElement.prototype, "content", {
			configurable: true,
			set(children) {
				this.replaceChildren(...children);
			},
		});
		HTMLElement.prototype.scrollIntoView ??= () => {};
		// The app's window has no focus: no focus and no blur event.
		HTMLElement.prototype.focus = () => {};
		palette = (await import("components/palette")).default;
	});

	it("goes away with the field, also when the names come later", async () => {
		let answer;
		palette(
			() => new Promise((resolve) => (answer = resolve)),
			() => {},
			"Type a name",
			() => {},
		);
		expect(rows()).toEqual(["Loading"]);
		mask().click();
		expect(document.querySelector("#palette")).toBe(null);
		expect(document.querySelector("#hints")).toBe(null);
		answer(["late.js"]);
		await new Promise((resolve) => setTimeout(resolve, 400));
		expect(document.querySelector("#hints")).toBe(null);
	});

	it("filters by what was typed without a focus event", async () => {
		palette(
			async (_, query = "") =>
				["one.js", "two.js"].filter((it) => it.includes(query)),
			() => {},
			"Type a name",
			() => {},
			{ dynamic: true },
		);
		await vi.waitFor(() => expect(rows()).toEqual(["one.js", "two.js"]));
		const input = document.querySelector("#palette input");
		input.value = "two";
		input.dispatchEvent(new Event("input"));
		await vi.waitFor(() => expect(rows()).toEqual(["two.js"]));
	});

	it("keeps the focus in its field while a row is tapped", async () => {
		const picked = vi.fn();
		palette(
			() => ["one.js"],
			picked,
			"Type a name",
			() => {},
		);
		await vi.waitFor(() => expect(rows()).toEqual(["one.js"]));
		const row = document.querySelector("#hints li");
		const press = new MouseEvent("mousedown", {
			bubbles: true,
			cancelable: true,
		});
		row.dispatchEvent(press);
		// Otherwise the field blurs, and the list is gone before the click.
		expect(press.defaultPrevented).toBe(true);
		row.click();
		expect(picked).toHaveBeenCalledWith("one.js");
	});

	it("tells its owner once that it closed", () => {
		const closed = vi.fn();
		palette(
			() => ["one.js"],
			() => {},
			"Type a name",
			closed,
		);
		const cover = mask();
		cover.click();
		cover.click();
		expect(closed).toHaveBeenCalledTimes(1);
	});
});
