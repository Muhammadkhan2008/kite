// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

const made = vi.hoisted(() => []);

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
		async connectToSession() {}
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
});
