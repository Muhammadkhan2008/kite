// @vitest-environment happy-dom
import drawMessage from "ai/messageBody";
import tag from "html-tag-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { active, keepOpen, openPage } = vi.hoisted(() => ({
	active: vi.fn(),
	keepOpen: vi.fn(async () => 41000),
	openPage: vi.fn(),
}));
vi.mock("vm/vms", () => ({ default: { active } }));
vi.mock("vm/ports", () => ({ keepOpen }));
vi.mock("native/browser", () => ({ default: { open: openPage } }));
vi.mock("lib/settings", () => ({
	default: { value: { previewMode: "inapp" } },
}));
// happy-dom's parser cannot carry DOMPurify.
vi.mock("dompurify", () => ({ default: { sanitize: (html) => html } }));
vi.mock("builtins/editorUtils", () => ({}));
vi.mock("components/toast", () => ({ default: vi.fn() }));

globalThis.tag = tag;
const vm = { id: "p1", name: "Box" };
let $message;
let outside;

beforeEach(() => {
	keepOpen.mockClear();
	openPage.mockClear();
	outside = vi.fn((event) => event.preventDefault());
	$message = document.createElement("div");
	$message.onclick = outside;
	document.body.replaceChildren($message);
});

async function tap(address) {
	drawMessage($message, `Open [the site](${address}) to see it.`);
	$message.querySelector("a").click();
	await vi.dynamicImportSettled();
}

describe("addresses in what the agent says", () => {
	it("opens the VM's own page through SSH while the agent works there", async () => {
		active.mockReturnValue(vm);
		await tap("http://localhost:3000/menu");
		expect(keepOpen).toHaveBeenCalledWith(vm, 3000);
		expect(openPage).toHaveBeenCalledWith("http://127.0.0.1:41000/menu");
		expect(outside).not.toHaveBeenCalled();
	});

	it("opens a page of this phone in Kite, and leaves websites to the app", async () => {
		active.mockReturnValue(null);
		await tap("http://0.0.0.0:3000/");
		expect(openPage).toHaveBeenCalledWith("http://127.0.0.1:3000/");
		expect(keepOpen).not.toHaveBeenCalled();
		await tap("https://example.com/");
		expect(outside).toHaveBeenCalledOnce();
	});
});
