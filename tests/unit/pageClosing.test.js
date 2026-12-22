// @vitest-environment happy-dom
import tag from "html-tag-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { animate } = vi.hoisted(() => ({ animate: vi.fn() }));
vi.mock("motion", () => ({ animate, press: vi.fn() }));
globalThis.tag = tag;

const { default: WCPage } = await import("components/WebComponents/wcPage");
customElements.define("wc-page", WCPage);
const { default: Page } = await import("components/page");
const { default: actionStack } = await import("lib/actionStack");

vi.mock("dialogs/confirm", () => ({ default: vi.fn() }));
vi.mock("lib/platform", () => ({ default: {} }));
vi.mock("lib/settings", () => ({ default: { value: {} } }));

/** A settings page that opens itself again when something changed. */
function open(name) {
	const page = Page(name);
	page.onhide = () => actionStack.remove("AI Agent");
	actionStack.push({ id: "AI Agent", action: page.hide });
	document.body.append(page);
	return page;
}

const titles = () =>
	[...document.querySelectorAll("wc-page")].map((page) => page.header.text);

describe("closing a page", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		document.body.innerHTML = "";
		while (actionStack.length) actionStack.remove("AI Agent");
		// A busy phone: the fade never reports that it ended.
		animate.mockReset().mockImplementation(() => new Promise(() => {}));
	});

	it("goes away also when its fade never ends", async () => {
		const page = open("one");
		page.hide();
		expect(page.style.pointerEvents).toBe("none");
		await vi.advanceTimersByTimeAsync(600);
		expect(titles()).toEqual([]);
	});

	it("keeps the way back of the next page when it is closed twice", async () => {
		const first = open("one");
		first.hide();
		open("two");
		first.hide();
		await vi.advanceTimersByTimeAsync(600);
		expect(titles()).toEqual(["two"]);
		expect(actionStack.length).toBe(1);
		await actionStack.pop();
		await vi.advanceTimersByTimeAsync(600);
		expect(titles()).toEqual([]);
	});

	it("stays when it is shown again during the fade", async () => {
		const page = open("one");
		page.hide();
		page.remove();
		document.body.append(page);
		await vi.advanceTimersByTimeAsync(600);
		expect(titles()).toEqual(["one"]);
		expect(page.style.pointerEvents).toBe("");
	});
});
