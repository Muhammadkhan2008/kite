// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

const made = vi.hoisted(() => []);
const control = vi.hoisted(() => ({
	failNext: false,
	gate: null,
	connected: true,
	stop: [],
	pid: 100,
}));

vi.mock("components/toast", () => ({ default: vi.fn() }));
vi.mock("agent/workspace", () => ({
	projectFolder: () => ({ url: "file:///sdcard/my app" }),
	toTerminalPath: (url) => url?.replace("file://", "") || null,
}));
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
			this.listeners = new Set();
			this.terminal = {
				onWriteParsed: (listener) => {
					this.listeners.add(listener);
					return { dispose: () => this.listeners.delete(listener) };
				},
			};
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
			this.pid = String(control.pid++);
			this.isConnected = control.connected;
		}
		write(data) {
			this.written = (this.written || "") + data;
			// A shell drops what is typed while it handles Ctrl+C.
			if (data.startsWith("\x03")) {
				this.written = this.written.slice(0, -data.length);
				this.written += `\x03${data.slice(2)}`;
				setTimeout(() => {
					this.written += "<prompt>";
					for (const listener of this.listeners) listener();
				}, 30);
			}
		}
		async terminate() {
			this.stopCalls = (this.stopCalls || 0) + 1;
			return control.stop.shift() || { stopped: true };
		}
		dispose() {
			this.disposed = true;
			return Promise.resolve({ stopped: true });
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
	beforeEach(async () => {
		tabs = document.createElement("div");
		body = document.createElement("div");
		emptied = 0;
		sessions.attach(tabs, body, () => emptied++);
		control.stop = [];
		while (sessions.count) await sessions.closeActive();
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
		await sessions.closeActive();
		expect(made[1].disposed).toBe(true);
		expect(state.component).toBe(made[0]);
		expect(emptied).toBe(0);
		await sessions.closeActive();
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

	it("names panel tabs Shell N and starts them in the project folder", async () => {
		await sessions.add();
		expect(names()[0]).toMatch(/^Shell \d+\*$/);
		expect(made[0].label).toBe(names()[0].slice(0, -1));
		expect(made[0].written).toBe("cd -- '/sdcard/my app'\r");
	});

	it("keeps a tab whose stop is unconfirmed, with Check status and Retry", async () => {
		await sessions.add();
		await sessions.add();
		control.stop = [
			{ stopped: false, error: "The terminal server did not reply" },
		];
		await sessions.closeActive();
		expect(sessions.count).toBe(2);
		expect(made[1].disposed).toBe(false);
		const bar = made[1].el.querySelector(".kite-panel-stop");
		expect(bar.textContent).toContain("Stop unconfirmed");
		expect(bar.textContent).toContain("Check status");
		const retry = [...bar.querySelectorAll("button")].find(
			(button) => button.textContent === "Retry",
		);
		retry.click();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(made[1].disposed).toBe(true);
		expect(sessions.count).toBe(1);
		expect(state.component).toBe(made[0]);
	});

	it("restarts only after the old shell is confirmed stopped", async () => {
		await sessions.add();
		control.stop = [{ stopped: false, error: "HTTP 500" }];
		expect(await sessions.restartActive()).toBe(null);
		expect(made).toHaveLength(1);
		expect(made[0].el.querySelector(".kite-panel-stop")).not.toBe(null);
		const retry = [...made[0].el.querySelectorAll("button")].find(
			(button) => button.textContent === "Retry",
		);
		retry.click();
		await new Promise((resolve) => setTimeout(resolve, 0));
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(made).toHaveLength(2);
		expect(made[0].disposed).toBe(true);
		expect(sessions.count).toBe(1);
		expect(state.component).toBe(made[1]);
	});

	it("does not connect or show a tab closed while it was starting", async () => {
		await sessions.add();
		let open;
		control.gate = new Promise((resolve) => {
			open = resolve;
		});
		const starting = sessions.add();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(state.component).toBe(made[1]);
		await sessions.closeActive();
		open();
		expect(await starting).toBe(null);
		expect(sessions.count).toBe(1);
		expect(state.component).toBe(made[0]);
		expect(made[1].written).toBeUndefined();
	});

	it("says a tab is stopping while its shell ends", async () => {
		await sessions.add({ name: "Shell A" });
		let finish;
		control.stop.push(
			new Promise((resolve) => {
				finish = resolve;
			}),
		);
		const closing = sessions.closeActive();
		await vi.waitFor(() => expect(names()).toEqual(["Shell A · stopping…*"]));
		finish({ stopped: false, error: "no reply" });
		await closing;
		expect(names()).toEqual(["Shell A*"]);
	});
});

describe("the terminal panel", () => {
	let panel;
	beforeEach(async () => {
		vi.resetModules();
		made.length = 0;
		Object.assign(control, { stop: [], gate: null, failNext: false });
		document.body.innerHTML = '<div id="root"><main></main></div>';
		vi.doMock("lib/platform", () => ({ default: { localExecution: true } }));
		globalThis.tag = (await import("html-tag-js")).default;
		panel = (await import("components/terminalPanel")).default;
	});

	it("does not send Ctrl+C to a new shell, so the project folder stays open", async () => {
		control.connected = true;
		expect(await panel.run("npm start")).toBe(true);
		expect(made[0].written).toBe("cd -- '/sdcard/my app'\rnpm start\r");
		expect(await panel.run("npm test")).toBe(true);
		expect(made[0].written).toContain("\rnpm start\r\x03<prompt>npm test\r");
		expect(made[0].listeners.size).toBe(0);
	});

	it("runs nothing and says so when the shell never connects", async () => {
		const { default: toast } = await import("components/toast");
		control.connected = false;
		vi.useFakeTimers({ shouldAdvanceTime: true });
		const running = panel.run("npm start");
		await vi.advanceTimersByTimeAsync(25000);
		expect(await running).toBe(false);
		expect(made[0].written || "").not.toContain("npm start");
		expect(toast).toHaveBeenLastCalledWith(
			expect.stringContaining("Nothing was run"),
		);
		vi.useRealTimers();
	});

	it("hides without giving the editor focus and keeps the shell", async () => {
		control.connected = true;
		await panel.open();
		const input = document.createElement("textarea");
		made[0].el.append(input);
		input.focus();
		panel.hide();
		expect(document.activeElement).toBe(document.body);
		expect(panel.isOpen).toBe(false);
		expect(made[0].disposed).toBe(false);
		await panel.open();
		expect(made).toHaveLength(1);
		expect(panel.isOpen).toBe(true);
	});
});

describe("the row of tabs", () => {
	/** happy-dom has no layout, so the boxes are given here. */
	function layout(strip, widths, visible) {
		Object.defineProperties(strip, {
			clientWidth: { value: visible, configurable: true },
			scrollWidth: { value: widths.reduce((a, b) => a + b, 0) },
		});
		strip.getBoundingClientRect = () => ({ left: 0, right: visible });
		[...strip.children].forEach((tab, index) => {
			const start = widths.slice(0, index).reduce((a, b) => a + b, 0);
			tab.getBoundingClientRect = () => ({
				left: start - strip.scrollLeft,
				right: start + widths[index] - strip.scrollLeft,
			});
		});
	}

	it("scrolls to the shown tab and fades the sides that hide more", async () => {
		const { default: tabStrip } = await import(
			"components/terminalPanel/tabStrip"
		);
		const strip = document.createElement("div");
		tabStrip.attach(strip, { show() {}, rename() {} });
		const list = ["a", "b", "c", "d"].map((name) => ({
			name,
			component: name,
		}));
		const shown = (current) => {
			tabStrip.render(list, current);
			layout(strip, [100, 100, 100, 100], 150);
			tabStrip.reveal();
			return [
				strip.scrollLeft,
				strip.classList.contains("more-left"),
				strip.classList.contains("more-right"),
			];
		};
		expect(shown("a")).toEqual([0, false, true]);
		expect(shown("c")).toEqual([158, true, true]);
		expect(shown("b")).toEqual([92, true, true]);
	});
});
