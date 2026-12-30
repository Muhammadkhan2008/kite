// @vitest-environment happy-dom
import tag from "html-tag-js";
import { beforeEach, expect, it, vi } from "vitest";

vi.mock("lib/actionStack", () => ({
	default: { push: vi.fn(), remove: vi.fn() },
}));
vi.mock("lib/restoreTheme", () => ({ default: vi.fn() }));
vi.mock("dialogs/restorePromptInput", () => ({ default: vi.fn() }));

globalThis.tag = tag;
const { default: prompt } = await import("dialogs/prompt");
const ok = () => document.querySelector("button[type=submit]");

beforeEach(() => {
	document.body.replaceChildren();
	// happy-dom calls "onfocus" without its element.
	vi.spyOn(HTMLElement.prototype, "focus").mockReturnValue();
	vi.stubGlobal("app", document.body);
	vi.stubGlobal("editorManager", {});
	vi.stubGlobal("strings", { ok: "OK", cancel: "Cancel" });
	vi.stubGlobal("system", { setInputType: vi.fn() });
});

it("waits for text when an empty answer means nothing", () => {
	prompt("Name", "");
	expect(ok().disabled).toBe(true);
});

it("takes an empty answer that means something", async () => {
	const answer = prompt("Key (leave empty to remove)", "", "text", {
		allowEmpty: true,
	});
	expect(ok().disabled).toBe(false);
	ok().click();
	expect(await answer).toBe("");
});

it("says what is wrong below the field, and stays open until it is right", async () => {
	const answer = prompt("Skill", "no", "textarea", {
		problem: (text) => (text === "yes" ? "" : "A skill starts with ---"),
	});
	ok().click();
	const $error = document.querySelector(".error-msg");
	expect($error.textContent).toBe("A skill starts with ---");
	const $input = document.querySelector("textarea");
	$input.value = "yes";
	$input.oninput();
	expect($error.textContent).toBe("");
	ok().click();
	expect(await answer).toBe("yes");
});
