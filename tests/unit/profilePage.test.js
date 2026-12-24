// @vitest-environment happy-dom
import tag from "html-tag-js";
import { expect, it, vi } from "vitest";

const cloud = vi.hoisted(() => ({
	known: {},
	isAvailable: () => true,
	session: () => (cloud.known.plan ? { login: "me" } : null),
	account: () => cloud.known,
	requestsLeft: () => 60,
	onChange(callback) {
		cloud.changed = callback;
		return () => {};
	},
}));
vi.mock("ai/cloud", () => ({ default: cloud }));
const own = vi.hoisted(() => ({ list: [], active: {} }));
vi.mock("ai/config", () => ({
	default: {
		onChange: () => () => {},
		activeProvider: () => own.active,
		activeModel: () => "deepseek-free",
		connected: () => own.list,
		baseUrlOf: () => "https://free.example/v1",
	},
}));
vi.mock("components/page", () => ({
	default: () => {
		const page = document.createElement("div");
		Object.defineProperty(page, "body", {
			set: (body) => page.replaceChildren(body),
		});
		return page;
	},
}));
vi.mock("dialogs/prompt", () => ({ default: async () => null }));
vi.mock("lib/actionStack", () => ({ default: { push() {}, remove() {} } }));
vi.mock("lib/profile", () => ({
	default: {
		onChange: () => () => {},
		get: () => ({ name: "" }),
		initials: () => "",
	},
}));
vi.mock("pages/themeSetting", () => ({ default: () => {} }));

globalThis.tag = tag;
const { default: Profile } = await import("pages/profile/profile");

const text = (page, selector) =>
	page.querySelector(selector).textContent.replace(/\s+/g, " ");

it("offers to sign in, and shows the plan as soon as you are", () => {
	globalThis.app = document.body;
	globalThis.acode = { exec: vi.fn() };
	const page = Profile();
	expect(text(page, ".profile-header")).toContain("Not signed in");
	page.querySelector(".profile-account .primary").click();
	expect(acode.exec).toHaveBeenCalledWith("open", "sign-in");
	cloud.known = { plan: { name: "Pro" }, usage: { limitRequests: 100 } };
	cloud.changed();
	expect(text(page, ".profile-header")).toContain("Signed in as me");
	expect(text(page, ".profile-account")).toContain("Pro");
	expect(text(page, ".profile-account")).toContain(
		"60 of 100 requests left today",
	);
	expect(page.querySelector(".profile-account .primary")).toBe(null);
});

it("lists the custom provider in use with its model", () => {
	globalThis.app = document.body;
	expect(text(Profile(), ".profile-keys")).toContain("Add a provider");
	own.active = { id: "custom", name: "Custom (OpenAI-compatible)" };
	own.list = [own.active, { id: "groq", name: "Groq" }];
	const keys = text(Profile(), ".profile-keys");
	expect(keys).toContain("Connected providers 2");
	expect(keys).toContain("Custom (OpenAI-compatible) deepseek-free Active");
	expect(keys).toContain("Groq free.example");
});
