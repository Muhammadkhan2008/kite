import checkPage from "agent/pageCheck";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { create } = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("lib/webview", () => ({ default: { create } }));

const LOCAL = "http://127.0.0.1:5173/";
let page;
let on;

beforeEach(() => {
	vi.useFakeTimers();
	on = {};
	let address = "";
	page = {
		isIsolated: true,
		on: (name, listener) => {
			on[name] = listener;
		},
		// Like the phone: the answer says which page was loaded.
		waitForLoad: vi.fn(async () => ({ url: address, title: "Todo" })),
		loadURL: vi.fn(async (url) => {
			address = url;
		}),
		goTo: (url) => {
			address = url;
		},
		evaluate: vi.fn(async (script) => {
			if (script === "location.href") return address;
			const step = JSON.parse(script.match(/\((\{"action".*\})\)\)$/)[1]);
			if (step.action === "still") return "1";
			if (step.action !== "look") return JSON.stringify(`Did ${step.action}`);
			return JSON.stringify({ title: "Todo", text: "Milk", controls: [] });
		}),
		capture: vi.fn(async () => "data:image/jpeg;base64,AAAA"),
		destroy: vi.fn(async () => {}),
	};
	create.mockReset().mockImplementation(async () => page);
});

async function check(...args) {
	const result = checkPage(...args).then(
		(value) => ({ value }),
		(error) => ({ error }),
	);
	await vi.runAllTimersAsync();
	const { value, error } = await result;
	if (error) throw error;
	return value;
}

describe("checking a page", () => {
	it("opens the real address in a view of its own, and always closes it", async () => {
		const report = await check(LOCAL);
		expect(create).toHaveBeenCalledWith({
			mode: "hidden",
			incognito: true,
			unattended: true,
		});
		expect(page.loadURL).toHaveBeenCalledWith(LOCAL);
		expect(report).toMatchObject({ title: "Todo", text: "Milk", errors: [] });
		expect(page.destroy).toHaveBeenCalledOnce();
	});

	it("shows how the page looks at the end, on a phone or on a desktop", async () => {
		const steps = [{ action: "click", target: "Add" }];
		const phone = await check(LOCAL, steps);
		expect(phone).toMatchObject({
			picture: "data:image/jpeg;base64,AAAA",
			unseen: 1,
		});
		expect(page.capture).toHaveBeenLastCalledWith(540);
		// The click comes first, then the canvases, then the picture.
		expect(page.evaluate.mock.calls.at(-1)[0]).toContain('"still"');
		await check(LOCAL, [], undefined, true);
		expect(create).toHaveBeenLastCalledWith(
			expect.objectContaining({ width: 1280, height: 800 }),
		);
		expect(page.capture).toHaveBeenLastCalledWith(1280);
	});

	it("still tells what is on the page when it cannot be drawn", async () => {
		vi.spyOn(console, "warn").mockImplementation(() => {});
		page.capture.mockRejectedValue(new Error("The page has no size yet"));
		const report = await check(LOCAL);
		expect(report).toMatchObject({ title: "Todo", text: "Milk" });
		expect(report.picture).toBeUndefined();
	});

	it("does the steps in order", async () => {
		const { steps } = await check(LOCAL, [
			{ action: "type", target: "Task", text: 5 },
			{ action: "wait", text: "20" },
			{ action: "click", target: "Add" },
			{ action: "hack" },
		]);
		expect(steps).toEqual([
			'type "Task": Did type',
			"wait: done",
			'click "Add": Did click',
			"hack: Failed: use click, type, press, read, scroll or wait",
		]);
	});

	it("reports errors with their place, failed files and dialogs", async () => {
		page.waitForLoad.mockImplementation(async () => {
			on.consoleMessage({
				level: "error",
				message: "Uncaught ReferenceError: a is not defined",
				sourceId: `${LOCAL}app.js`,
				lineNumber: 7,
			});
			on.consoleMessage({ level: "log", message: "hello" });
			on.consoleMessage({
				level: "error",
				message: "Failed to load resource: 404",
			});
			on.httpError({
				url: `${LOCAL}logo.png`,
				statusCode: 404,
				isForMainFrame: false,
			});
			on.httpError({ url: `${LOCAL}favicon.ico`, statusCode: 404 });
			on.jsConfirm({ message: "Sure?" });
		});
		expect(await check(LOCAL)).toMatchObject({
			errors: ["Uncaught ReferenceError: a is not defined (/app.js:7)"],
			failed: ["/logo.png (HTTP 404)"],
			dialogs: ["confirm: Sure?"],
		});
	});

	it("says when no server answers, and closes the view", async () => {
		page.waitForLoad.mockRejectedValue(
			new Error("WebView failed to load: net::ERR_CONNECTION_REFUSED"),
		);
		await expect(check(LOCAL)).rejects.toThrow(
			/could not be opened \(net::ERR_CONNECTION_REFUSED\)/,
		);
		expect(page.destroy).toHaveBeenCalledOnce();
	});

	it("looks at a page that never stops loading as it is", async () => {
		page.waitForLoad.mockRejectedValue(
			new Error("Timed out waiting for the WebView to finish loading"),
		);
		const report = await check(LOCAL);
		expect(report.text).toBe("Milk");
		expect(report.errors).toEqual(["The page still loads after 15 s."]);
	});

	it("stops at once and closes the view", async () => {
		const stop = new AbortController();
		page.evaluate.mockImplementation(async () => {
			stop.abort();
			throw new Error("WebView has been destroyed");
		});
		await expect(check(LOCAL, [], stop.signal)).rejects.toMatchObject({
			name: "AbortError",
		});
		expect(page.destroy).toHaveBeenCalled();
	});
});

describe("websites", () => {
	const click = [{ action: "click", target: "Buy" }];

	it("never clicks or types on one", async () => {
		for (const url of [
			"https://shop.example/",
			"http://127.0.0.1.shop.example/",
			"http://10.shop.example/",
		]) {
			await expect(check(url, click)).rejects.toThrow(/only work on a local/);
		}
		expect(create).not.toHaveBeenCalled();
		for (const url of ["http://localhost:3000/", "http://192.168.1.7:8080/"]) {
			await expect(check(url, click)).resolves.toBeTruthy();
		}
	});

	it("does nothing more when a local page leads to one", async () => {
		page.loadURL.mockImplementation(async () =>
			page.goTo("https://shop.example/account"),
		);
		await expect(check(LOCAL, click)).rejects.toThrow(/not a local page/);
	});

	it("never shows one with the user's own logins", async () => {
		page.isIsolated = false;
		await expect(check("https://mail.example/")).rejects.toThrow(/too old/);
		expect(page.loadURL).not.toHaveBeenCalled();
		await expect(check(LOCAL)).resolves.toBeTruthy();
	});

	it("gives up on a page that never answers, instead of waiting forever", async () => {
		page.evaluate.mockImplementation(() => new Promise(() => {}));
		await expect(check(LOCAL)).rejects.toThrow(/does not answer.*endless loop/);
		expect(page.destroy).toHaveBeenCalledOnce();
		create.mockImplementation(() => new Promise(() => {}));
		await expect(check(LOCAL)).rejects.toThrow(/did not start/);
	});

	it("stops at once while a page does not answer", async () => {
		page.evaluate.mockImplementation(() => new Promise(() => {}));
		const task = new AbortController();
		const result = checkPage(LOCAL, [], task.signal).catch((error) => error);
		await vi.advanceTimersByTimeAsync(3000);
		task.abort();
		await vi.advanceTimersByTimeAsync(0);
		expect(page.destroy).toHaveBeenCalledOnce();
		expect((await result).name).toBe("AbortError");
	});
});
