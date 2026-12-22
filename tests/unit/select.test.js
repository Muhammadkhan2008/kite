// @vitest-environment happy-dom
import tag from "html-tag-js";
import { beforeEach, expect, it, vi } from "vitest";

// DOMPurify needs a real browser.
vi.mock("dompurify", () => ({ default: { sanitize: (html) => html } }));
vi.mock("lib/actionStack", () => ({
	default: { push: vi.fn(), remove: vi.fn() },
}));
vi.mock("lib/restoreTheme", () => ({ default: vi.fn() }));
vi.mock("lib/fileIcons", () => ({ default: { icon: () => "file" } }));

globalThis.tag = tag;
const { default: select } = await import("dialogs/select");
const row = () => document.querySelector(".tile .text");

beforeEach(() => {
	document.body.replaceChildren();
	vi.stubGlobal("app", document.body);
});

it("shows code, commits and file names as they are", () => {
	const line = '<div class="card"> <!-- TODO: a & b -->';
	select("Bookmarks", [["0", line]]);
	expect(row().textContent).toBe(line);
	expect(row().children).toHaveLength(0);
});

it("shows HTML only to those who ask for it", () => {
	select("Plugin", [["0", "<b>Bold</b>"]], { html: true });
	expect(row().innerHTML).toBe("<b>Bold</b>");
});

it("rejects a dismissed list only on request", async () => {
	const closed = select("Run", ["one"]);
	document.querySelector(".mask").click();
	expect(await closed).toBeUndefined();
	document.body.replaceChildren();
	const refused = select("Run", ["one"], { rejectOnCancel: true });
	document.querySelector(".mask").click();
	await expect(refused).rejects.toBeUndefined();
});
