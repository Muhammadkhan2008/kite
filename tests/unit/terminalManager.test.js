// @vitest-environment happy-dom
import tag from "html-tag-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const files = vi.hoisted(() => []);
vi.mock("lib/editorFile", () => ({
	default: class {
		constructor(filename, options) {
			Object.assign(this, { filename, content: options.content });
			this.pinned = !!options.pinned;
			files.push(this);
		}
		setCustomTitle() {}
		makeActive() {}
		async remove() {
			if (this.removed) return;
			this.removed = true;
			this.onclose?.();
		}
	},
}));
vi.mock("components/quickTools", () => ({
	default: { $toggler: document.createElement("span") },
}));
vi.mock("components/toast", () => ({ default: vi.fn() }));
vi.mock("dialogs/alert", () => ({ default: vi.fn() }));
vi.mock("dialogs/confirm", () => ({ default: vi.fn(async () => true) }));
vi.mock("dialogs/select", () => ({ default: vi.fn() }));
vi.mock("lib/openFile", () => ({ default: vi.fn() }));
vi.mock("lib/openFolder", () => ({ default: vi.fn() }));
vi.mock("lib/storageAccess", () => ({ default: async () => {} }));
vi.mock("lib/terminalKey", () => ({
	loadKey: async () => {},
	withKey: (url) => url,
}));
vi.mock("lib/fonts", () => ({
	default: { get: () => null, family: (name) => name },
}));
vi.mock("lib/settings", () => ({ default: { value: {}, on() {}, off() {} } }));
vi.mock("lib/platform", () => ({ default: {} }));
vi.mock("bridge", () => ({ default: { start: async () => {} } }));
vi.mock("cm/commandRegistry", () => ({
	executeCommand: vi.fn(),
	getEffectiveKeyBindings: () => ({}),
	getResolvedKeyBindingsVersion: () => 0,
}));
vi.mock("components/terminal/terminalDefaults", () => ({
	DEFAULT_TERMINAL_SETTINGS: {},
	getTerminalSettings: () => ({
		fontSize: 12,
		scrollback: 100,
		tabStopWidth: 4,
	}),
}));
vi.mock("native/browser", () => ({ default: {} }));
vi.mock("utils/helpers", () => ({
	default: { parseJSON: (text) => (text ? JSON.parse(text) : null) },
}));
vi.mock("utils/haptic", () => ({ default: vi.fn() }));
vi.mock("components/terminal/terminalThemeManager", () => ({
	default: { getTheme: () => ({ background: "#000" }) },
}));
vi.mock("@xterm/addon-fit", () => ({
	FitAddon: class {
		activate() {}
		fit() {}
		dispose() {}
	},
}));
vi.mock("components/terminal/ligatures", () => ({ default: class {} }));
vi.mock("components/terminal/webglWorks", () => ({ default: () => false }));

// happy-dom cannot draw; xterm only needs to believe that it can.
HTMLCanvasElement.prototype.getContext = () =>
	new Proxy(
		{},
		{
			get: () => () => ({ width: 8, data: [], addColorStop() {} }),
			set: () => true,
		},
	);
globalThis.tag = tag;
globalThis.strings = { error: "Error", confirm: "Confirm" };
const { default: manager } = await import(
	"components/terminal/terminalManager"
);
const { default: TerminalComponent } = await import(
	"components/terminal/terminal"
);
const { default: quickTools } = await import("components/quickTools");
const { default: toast } = await import("components/toast");

const SAVED = "acodeTerminalSessions";
let pid = 100;
/** Shells of the pretend phone: pid → running. */
let shells;
let holdStart;
let resized;

beforeEach(() => {
	vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 20 });
	files.length = 0;
	shells = new Map();
	holdStart = null;
	resized = [];
	localStorage.clear();
	manager.terminals.clear();
	globalThis.editorManager = { activeFile: null };
	globalThis.Terminal = {
		isInstalled: async () => true,
		isSupported: async () => true,
		isAxsRunning: async () => true,
		formatError: String,
	};
	globalThis.Executor = {
		stopService: vi.fn(() => shells.clear()),
		listAllProcesses: async () => [],
	};
	globalThis.Bridge = {
		http: {
			async sendRequest(url, { data }, ok) {
				const path = new URL(url).pathname;
				if (path === "/status") return ok({ status: 200, data: "OK" });
				if (path === "/terminals") {
					await holdStart;
					shells.set(String(++pid), true);
					return ok({ status: 200, data: String(pid) });
				}
				const [, , id, action] = path.split("/");
				if (action === "terminate") shells.delete(id);
				if (action === "resize") resized.push(`${data.cols}x${data.rows}`);
				ok({ status: 200, data: "" });
			},
		},
	};
	globalThis.WebSocket = class extends EventTarget {
		static OPEN = 1;
		readyState = 1;
		constructor() {
			super();
			setTimeout(() => this.onopen?.(), 5);
		}
		send() {}
		close() {
			setTimeout(() => this.onclose?.({}), 0);
		}
	};
});

afterEach(async () => {
	for (const id of [...manager.terminals.keys()]) {
		await manager.closeTerminal(id, true);
	}
	await vi.advanceTimersByTimeAsync(20_000);
	vi.useRealTimers();
});

/** A shell of the panel at the bottom: it is not one of the manager's. */
async function panelShell() {
	const component = new TerminalComponent({ serverMode: true });
	await component.connectToSession();
	return component;
}

describe("closing terminals", () => {
	it("leaves the shells of the panel alone", async () => {
		const panel = await panelShell();
		const { file } = await manager.createServerTerminal();
		expect(shells.size).toBe(2);
		await file.remove(true);
		await vi.advanceTimersByTimeAsync(60_000);
		expect([...shells.keys()]).toEqual([panel.pid]);
		expect(Executor.stopService).not.toHaveBeenCalled();
		await panel.dispose();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(Executor.stopService).toHaveBeenCalledTimes(1);
	});

	it("ends the shell of a tab that closed while it was starting", async () => {
		let go;
		holdStart = new Promise((resolve) => {
			go = resolve;
		});
		const starting = manager.createServerTerminal().catch((error) => error);
		await vi.advanceTimersByTimeAsync(200);
		await files[0].remove(true);
		go();
		await starting;
		await vi.advanceTimersByTimeAsync(1000);
		expect(shells.size).toBe(0);
		expect(manager.getAllTerminals().size).toBe(0);
	});

	it("brings back the button of the quick tools", async () => {
		const { $toggler } = quickTools;
		const { file, component } = await manager.createServerTerminal();
		const { textarea } = component.terminal;
		textarea.dispatchEvent(new Event("focus"));
		await vi.advanceTimersByTimeAsync(1000);
		expect($toggler.style.display).toBe("none");
		await file.remove(true);
		await vi.advanceTimersByTimeAsync(1000);
		expect($toggler.style.display).toBe("");
	});
});

describe("names", () => {
	it("do not grow with every restart, and stay the tab's own", async () => {
		const first = await manager.createServerTerminal({ name: "Codex" });
		await first.component.onTitleChange("~/shop");
		expect(first.file.filename).toBe("Codex - ~/shop");
		// The app starts again: the shell still runs.
		manager.terminals.clear();
		await manager.restorePersistedSessions();
		const [again] = manager.terminals.values();
		expect(again.file.filename).toBe("Codex - ~/shop");
		expect(again.name).toBe("Codex");
		await again.component.onTitleChange("~/blog");
		expect(again.file.filename).toBe("Codex - ~/blog");
	});

	it("differ when two are opened at once", async () => {
		const both = await Promise.all([
			manager.createServerTerminal(),
			manager.createServerTerminal(),
		]);
		expect(both.map(({ name }) => name)).toEqual(["Terminal 1", "Terminal 2"]);
	});

	it("of SSH terminals are not kept as shells of this phone", async () => {
		globalThis.sftp = {
			openShellUsingProfile: (id, cols, rows, onEvent) =>
				onEvent({ type: "ready", sessionId: "7" }),
			resizeShell() {},
			closeShell: (id, ok) => ok(),
		};
		const { file } = await manager.createTerminal({
			name: "SSH - box",
			remoteSsh: { profileId: "profile-1", displayName: "box" },
		});
		file.onpinstatechange(true);
		expect(JSON.parse(localStorage.getItem(SAVED) || "[]")).toEqual([]);
	});
});

it("closes an SSH shell that opened after its tab was closed", async () => {
	let event;
	const closed = [];
	globalThis.sftp = {
		openShellUsingProfile: (id, cols, rows, onEvent) => {
			event = onEvent;
		},
		resizeShell() {},
		closeShell: (id, ok) => {
			closed.push(id);
			ok?.();
		},
	};
	const component = new TerminalComponent({
		remoteSsh: { profileId: "profile-1" },
	});
	const opening = component.connectToSession().catch((error) => error);
	await component.dispose();
	event({ type: "ready", sessionId: "7" });
	expect((await opening).cancelled).toBe(true);
	expect(closed).toEqual(["7"]);
});

it("tells the shell its size, also when it changed by one", async () => {
	const { terminal } = await panelShell();
	terminal.resize(60, 30);
	await vi.advanceTimersByTimeAsync(500);
	terminal.resize(62, 30);
	terminal.resize(61, 30);
	await vi.advanceTimersByTimeAsync(500);
	expect(resized.at(-1)).toBe("61x30");
});

describe("installing Linux", () => {
	let end;
	let installs;
	beforeEach(() => {
		installs = 0;
		let installed = false;
		Terminal.isInstalled = async () => installed;
		Terminal.install = (say) => {
			installs++;
			return new Promise((resolve) => {
				end = () => {
					say("stdout done");
					installed = true;
					resolve(true);
				};
			});
		};
	});

	/** Of the tabs that are open. */
	const names = () =>
		files.filter((it) => !it.removed).map(({ filename }) => filename);

	it("happens once, however many ask for it", async () => {
		const both = [
			manager.checkAndInstallTerminal(),
			manager.checkAndInstallTerminal(),
		];
		await vi.advanceTimersByTimeAsync(500);
		expect(installs).toBe(1);
		end();
		expect(await Promise.all(both)).toEqual([
			{ success: true },
			{ success: true },
		]);
	});

	it("goes on when its tab is closed, and says when it is ready", async () => {
		const asked = manager.checkAndInstallTerminal();
		await vi.advanceTimersByTimeAsync(500);
		await files[0].remove(true);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(Executor.stopService).not.toHaveBeenCalled();
		end();
		expect(await asked).toEqual({ success: true });
		expect(toast).toHaveBeenCalledWith("Linux is ready");
	});

	it("does not leave a tab without a shell behind", async () => {
		const opened = manager.createTerminal();
		await vi.advanceTimersByTimeAsync(500);
		expect(names()).toEqual(["Terminal Installation"]);
		end();
		await vi.advanceTimersByTimeAsync(500);
		await opened;
		expect(names()).toEqual(["Terminal 1"]);
	});

	it("offers a terminal when nobody opened one", async () => {
		const asked = manager.checkAndInstallTerminal();
		await vi.advanceTimersByTimeAsync(500);
		end();
		await asked;
		const $button = files[0].content.querySelector(".install-end button");
		expect($button.textContent.trim()).toBe("Open a terminal");
		$button.click();
		await vi.advanceTimersByTimeAsync(500);
		expect(names()).toEqual(["Terminal 1"]);
	});

	it("can be tried again after it failed", async () => {
		const install = Terminal.install;
		Terminal.install = async () => false;
		const asked = manager.checkAndInstallTerminal();
		await vi.advanceTimersByTimeAsync(500);
		expect((await asked).success).toBe(false);
		const $button = files[0].content.querySelector(".install-end button");
		expect($button.textContent.trim()).toBe("Try again");
		Terminal.install = install;
		$button.click();
		await vi.advanceTimersByTimeAsync(500);
		expect(installs).toBe(1);
		end();
		await vi.advanceTimersByTimeAsync(500);
		expect(names()).toEqual(["Terminal 1"]);
	});
});
