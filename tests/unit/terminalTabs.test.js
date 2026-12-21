// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

const made = vi.hoisted(() => []);
const control = vi.hoisted(() => ({ failNext: false, gate: null }));

vi.mock("components/toast", () => ({ default: vi.fn() }));
vi.mock("components/terminal/loader", () => ({
	loadTerminalManager: async () => ({
		checkAndInstallTerminal: async () => ({ success: true }),
		getTerminalStyles: () => "",
	}),
}));
vi.mock("components/terminal/terminal", () => ({
	default: class {
		constructor() {
			this.disposed = false;
			made.push(this);
		}
		mount(el) {
			this.el = el;
		}
		async connectToSession() {
			if (control.gate) await control.gate;
			if (control.failNext) {
				control.failNext = false;
				throw new Error("no shell");
			}
		}
		dispose() {
			this.disposed = true;
		}
		fitAndResizeTerminal() {}
		focus() {}
	},
}));

const { default: sessions } = await import("components/terminalPanel/sessions");
const { default: state } = await import("components/terminalPanel/state");

describe("terminal panel tabs", () => {
	let tabs;
	let body;
	let emptied;
	beforeEach(() => {
		tabs = document.createElement("div");
		body = document.createElement("div");
		emptied = 0;
		sessions.attach(tabs, body, () => emptied++);
		while (sessions.count) sessions.closeActive();
		made.length = 0;
		emptied = 0;
		control.failNext = false;
		control.gate = null;
		body.replaceChildren();
	});

	const names = () =>
		[...tabs.children].map(
			(tab) => tab.textContent + (tab.classList.contains("active") ? "*" : ""),
		);

	it("opens several shells and keeps them all running", async () => {
		await sessions.add();
		await sessions.add();
		await sessions.add();
		expect(sessions.count).toBe(3);
		expect(names().filter((name) => name.endsWith("*"))).toHaveLength(1);
		expect(state.component).toBe(made[2]);
		tabs.children[0].click();
		expect(state.component).toBe(made[0]);
		expect(made[2].el.hidden).toBe(true);
		expect(made[0].el.hidden).toBe(false);
		expect(made.some((term) => term.disposed)).toBe(false);
	});

	it("closes one tab, shows a neighbour, and hides the panel after the last", async () => {
		await sessions.add();
		await sessions.add();
		sessions.closeActive();
		expect(made[1].disposed).toBe(true);
		expect(state.component).toBe(made[0]);
		expect(emptied).toBe(0);
		sessions.closeActive();
		expect(sessions.count).toBe(0);
		expect(emptied).toBe(1);
	});

	it("closes a tab whose shell exits", async () => {
		await sessions.add();
		await sessions.add();
		made[0].onProcessExit();
		expect(sessions.count).toBe(1);
		expect(state.component).toBe(made[1]);
	});

	it("keeps the panel open when the only tab restarts", async () => {
		await sessions.add();
		sessions.active().name = "server";
		await sessions.restartActive();
		expect(emptied).toBe(0);
		expect(made[0].disposed).toBe(true);
		expect(sessions.count).toBe(1);
		expect(state.component).toBe(made[1]);
		expect(names()).toEqual(["server*"]);
		expect(made[1].el.hidden).toBe(false);
	});

	it("restarts the shown tab in place among several", async () => {
		await sessions.add();
		await sessions.add();
		await sessions.add();
		tabs.children[1].click();
		const before = names();
		await sessions.restartActive();
		expect(names()).toEqual(before);
		expect(before[1].endsWith("*")).toBe(true);
		expect(state.component).toBe(made[3]);
		tabs.children[0].click();
		expect(state.component).toBe(made[0]);
		expect(made[3].el.hidden).toBe(true);
	});

	it("offers Retry when the restarted shell fails, without hiding the panel", async () => {
		await sessions.add();
		control.failNext = true;
		expect(await sessions.restartActive()).toBe(null);
		expect(emptied).toBe(0);
		const retry = body.querySelector(".kite-panel-retry button");
		expect(retry).not.toBe(null);
		retry.click();
		await new Promise((resolve) => setTimeout(resolve, 0));
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(sessions.count).toBe(1);
		expect(body.querySelector(".kite-panel-retry")).toBe(null);
	});

	it("stops at eight tabs when two are added at the same time", async () => {
		for (let i = 0; i < 7; i++) await sessions.add();
		let open;
		control.gate = new Promise((resolve) => {
			open = resolve;
		});
		const both = Promise.all([sessions.add(), sessions.add()]);
		open();
		const [first, second] = await both;
		expect(sessions.count).toBe(8);
		expect([first, second].filter(Boolean)).toHaveLength(1);
		await sessions.add();
		expect(sessions.count).toBe(8);
	});

	it("frees the reserved slot when a new tab fails", async () => {
		for (let i = 0; i < 7; i++) await sessions.add();
		control.failNext = true;
		expect(await sessions.add()).toBe(null);
		expect(await sessions.add()).not.toBe(null);
		expect(sessions.count).toBe(8);
	});
});
