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
vi.mock("ai/config", () => ({
	default: { onChange: () => () => {}, activeProvider: () => ({}) },
}));
vi.mock("ai/providers", () => ({ default: [] }));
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

it("shows the plan of Kite Cloud as soon as you are signed in", () => {
	globalThis.app = document.body;
	const page = Profile();
	const plan = () =>
		page.querySelector(".profile-plan").textContent.replace(/\s+/g, " ");
	expect(plan()).toContain("Free Bring your own key");
	expect(plan()).toContain("Open");
	cloud.known = { plan: { name: "Pro" }, usage: { limitRequests: 100 } };
	cloud.changed();
	expect(plan()).toContain("Pro Kite Cloud");
	expect(plan()).toContain("60 of 100 requests left today");
	expect(plan()).toContain("Signed in");
});
