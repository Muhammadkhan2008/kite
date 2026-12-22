// @vitest-environment happy-dom
import tag from "html-tag-js";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

vi.mock("lib/actionStack", () => ({
	default: { push: vi.fn(), remove: vi.fn() },
}));
vi.mock("lib/restoreTheme", () => ({ default: vi.fn() }));

// happy-dom's parser cannot carry DOMPurify; it is tested in a browser.
vi.mock("dompurify", () => ({ default: { sanitize: (html) => html } }));

let alert;
beforeAll(async () => {
	globalThis.tag = tag;
	globalThis.strings = { ok: "OK" };
	globalThis.app = document.body;
	({ default: alert } = await import("dialogs/alert"));
});
afterEach(() => {
	document.body.innerHTML = "";
});
const shown = () => document.querySelector(".alert .message");

it("keeps the lines of a plain text, also with an address in it", () => {
	alert("Tools", "2 tools\n\nadd: see https://a.io/x\n&lt;b&gt;");
	expect(shown().querySelectorAll("br")).toHaveLength(3);
	expect(shown().querySelector("a").textContent).toBe("https://a.io/x");
	expect(shown().querySelector("b")).toBeNull();
});

it("leaves HTML as it is", () => {
	alert("Tools", "<p>one\ntwo</p>\n<p>three</p>");
	expect(shown().querySelector("br")).toBeNull();
	expect(shown().querySelectorAll("p")).toHaveLength(2);
});
