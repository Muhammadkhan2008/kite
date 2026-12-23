// @vitest-environment happy-dom
import tag from "html-tag-js";
import { beforeEach, expect, it, vi } from "vitest";

const phone = vi.hoisted(() => ({
	models: [],
	pulls: new Map(),
	said: [],
	inUse: "",
}));
vi.mock("components/page", () => ({
	default: () => {
		const page = document.createElement("div");
		Object.defineProperty(page, "body", {
			set: (body) => page.replaceChildren(body),
		});
		page.hide = () => {
			page.onhide();
			page.replaceWith();
		};
		return page;
	},
}));
vi.mock("ai/config", () => ({
	default: {
		value: { models: {} },
		activeProvider: () => ({ id: phone.inUse ? "ollama" : "openai" }),
		activeModel: () => phone.inUse,
		async update({ models }) {
			phone.inUse = models.ollama;
		},
	},
}));
vi.mock("ai/ollama", () => ({
	OFFLINE_MODELS: [{ id: "qwen:1b", name: "Qwen 1B" }],
	default: {
		isRunning: async () => true,
		isInstalled: async () => true,
		models: async () => phone.models.map((name) => ({ name })),
		pull: (id, report, signal) =>
			new Promise((resolve, reject) => {
				phone.pulls.set(id, { report, resolve });
				signal.onabort = () => reject(new Error("aborted"));
			}),
		async remove(id) {
			phone.models = phone.models.filter((name) => name !== id);
		},
	},
}));
vi.mock("components/toast", () => ({
	default: (text) => phone.said.push(text),
}));
vi.mock("dialogs/confirm", () => ({
	default: async (title) => title === "Delete model",
}));
vi.mock("dialogs/prompt", () => ({ default: async () => "me/own:7b" }));
vi.mock("lib/actionStack", () => ({ default: { push() {}, remove() {} } }));
vi.mock("lib/platform", () => ({ default: { localExecution: true } }));
vi.mock("utils/helpers", () => ({
	default: { errorMessage: (error) => error.message },
}));

globalThis.tag = tag;
const { default: offlineAi } = await import("pages/offlineAi");

beforeEach(() => {
	document.body.innerHTML = "";
	globalThis.app = document.body;
	phone.models = [];
	phone.said.length = 0;
	phone.inUse = "";
});

it("shows a download that goes on after the page was closed", async () => {
	const first = await open();
	button("Qwen 1B", "Download").click();
	await vi.waitFor(() => expect(phone.pulls.has("qwen:1b")).toBe(true));
	const { report, resolve } = phone.pulls.get("qwen:1b");
	report(0.1, "pulling");
	expect(card("Qwen 1B").textContent).toContain("10% · pulling");
	first.hide();
	await open();
	expect(card("Qwen 1B").textContent).toContain("10% · pulling");
	const cancel = button("Qwen 1B", "Cancel");
	report(0.55, "pulling");
	expect(card("Qwen 1B").textContent).toContain("55% · pulling");
	expect(button("Qwen 1B", "Cancel")).toBe(cancel);
	phone.models = ["qwen:1b"];
	resolve();
	await vi.waitFor(() => expect(button("Qwen 1B", "Use")).toBeTruthy());
});

it("shows a model that you named yourself while it downloads, with Cancel", async () => {
	await open();
	document.querySelector(".oa-link").click();
	await vi.waitFor(() => expect(button("me/own:7b", "Cancel")).toBeTruthy());
	button("me/own:7b", "Cancel").click();
	await vi.waitFor(() => expect(phone.said).toEqual(["Download cancelled"]));
	expect(card("me/own:7b")).toBeUndefined();
});

it("uses another model when the one in use is deleted", async () => {
	phone.models = ["me/own:7b", "qwen:1b"];
	phone.inUse = "me/own:7b";
	await open();
	await vi.waitFor(() => expect(card("me/own:7b")).toBeTruthy());
	card("me/own:7b").querySelector(".delete").click();
	await vi.waitFor(() => expect(phone.inUse).toBe("qwen:1b"));
	card("Qwen 1B").querySelector(".delete").click();
	await vi.waitFor(() => expect(phone.said.at(-1)).toContain("Choose another"));
});

async function open() {
	const page = offlineAi();
	await vi.waitFor(() => expect(page.textContent).toContain("Running"));
	return page;
}

function card(name) {
	return [...document.querySelectorAll(".oa-model")].find(
		(it) => it.querySelector("strong").textContent === name,
	);
}

function button(name, label) {
	return [...(card(name)?.querySelectorAll("button") || [])].find(
		(it) => it.textContent.trim() === label,
	);
}
