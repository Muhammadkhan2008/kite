// @vitest-environment happy-dom
import tag from "html-tag-js";
import { expect, it } from "vitest";

globalThis.tag = tag;
const { default: approvalCard } = await import("ai/approvalCard");

const workspace = { name: "shop", terminalPath: "/home/shop" };

it("shows the whole address, why it asks, and what Always is for", async () => {
	const url = `https://evil.example/${"a".repeat(300)}?key=sk-123`;
	const { $el, decision } = approvalCard(
		{ name: "read_url", args: { url } },
		{ risk: "read" },
		{ workspace, site: "evil.example" },
	);
	expect($el.querySelector(".tool-details").textContent).toBe(url);
	expect($el.querySelector(".approval-note").textContent).toContain(
		"put this address together itself",
	);
	const always = $el.querySelector(".always");
	expect(always.textContent.trim()).toBe("Always for evil.example");
	always.click();
	expect(await decision).toBe("always");
});

it("asks about a command as before", () => {
	const { $el } = approvalCard(
		{ name: "run_command", args: { command: "npm test" } },
		{ risk: "command" },
		{ workspace },
	);
	expect($el.querySelector(".approval-note")).toBeNull();
	expect($el.querySelector(".always").textContent.trim()).toBe(
		"Always in shop",
	);
	expect($el.querySelector(".approval-where").textContent).toContain(
		"/home/shop",
	);
});
