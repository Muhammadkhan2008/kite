// @vitest-environment happy-dom
import { createRequire } from "node:module";
import tag from "html-tag-js";
import { expect, it, vi } from "vitest";

createRequire(import.meta.url)("html-tag-js/polyfill");
vi.mock("sidebarApps", () => ({ default: { get: () => null } }));
vi.mock("motion", () => ({ animate: async () => {} }));

it("a notification shows its text as it is", async () => {
	vi.stubGlobal("tag", tag);
	vi.stubGlobal("strings", { "just now": "now" });
	const { default: notifications } = await import("lib/notificationManager");
	const $item = notifications.createNotificationElement({
		id: "n1",
		title: "Error in <App> & more",
		message: "if (a < b && c > d) <img src=x onerror=alert(1)>",
		time: new Date(),
		actions: [{ text: "Open <App>" }],
	});
	expect($item.querySelector(".notification-title").textContent).toContain(
		"Error in <App> & more",
	);
	expect($item.querySelector(".notification-message").textContent).toBe(
		"if (a < b && c > d) <img src=x onerror=alert(1)>",
	);
	expect($item.querySelector(".notification-action").textContent.trim()).toBe(
		"Open <App>",
	);
	expect($item.querySelector("img")).toBeNull();
});
