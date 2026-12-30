// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";

vi.mock("fileSystem", () => ({ default: vi.fn() }));
const addedFolder = vi.hoisted(() => []);
vi.mock("lib/openFolder", () => ({ addedFolder }));

const select = vi.hoisted(() => vi.fn());
vi.mock("dialogs/select", () => ({ default: select }));

const {
	askWorkspace,
	getWorkspace,
	onProjectChange,
	resolvePath,
	setProject,
	toTerminalPath,
} = await import("agent/workspace");
const workspace = { url: "file:///storage/emulated/0/proj" };

describe("agent workspace", () => {
	it("resolves relative paths inside the workspace", () => {
		expect(resolvePath(workspace, "src/./app.js")).toMatchObject({
			url: "file:///storage/emulated/0/proj/src/app.js",
			relative: "src/app.js",
		});
		expect(resolvePath(workspace, ".").relative).toBe(".");
		expect(resolvePath(workspace, "a/../b.txt").relative).toBe("b.txt");
	});

	it("understands full paths of the machine", () => {
		const onVm = {
			url: "sftp://vm/home/me/app",
			vm: { folder: "/home/me/app" },
		};
		const local = { ...workspace, terminalPath: "/sdcard/proj" };
		const relative = (place, path) => resolvePath(place, path).relative;
		expect(relative(onVm, "/home/me/app/src/a.js")).toBe("src/a.js");
		expect(relative(onVm, "/home/me/app")).toBe(".");
		expect(relative(local, "/sdcard/proj/a.js")).toBe("a.js");
		expect(relative(onVm, "/index.html")).toBe("index.html");
		for (const path of ["/home/me/app2/a.js", "/etc/nginx/nginx.conf", "~/a"]) {
			expect(() => resolvePath(onVm, path)).toThrow(/outside the workspace/);
		}
		expect(() => resolvePath(onVm, "/home/me/app/../x")).toThrow(/escapes/);
	});

	it("refuses paths that leave the workspace", () => {
		expect(() => resolvePath(workspace, "../secret")).toThrow(/escapes/);
		expect(() => resolvePath(workspace, "a/../../x")).toThrow(/escapes/);
	});

	it("tells its listeners when a folder opens or closes, not only about a pick", () => {
		const handlers = new Map();
		globalThis.editorManager = {
			on: (events, handler) => events.map((it) => handlers.set(it, handler)),
			off: (events) => events.map((it) => handlers.delete(it)),
		};
		const listener = vi.fn();
		const off = onProjectChange(listener);
		handlers.get("add-folder")();
		handlers.get("remove-folder")();
		setProject("public");
		expect(listener).toHaveBeenCalledTimes(3);
		off();
		setProject("public");
		expect(handlers.size).toBe(0);
		expect(listener).toHaveBeenCalledTimes(3);
		delete globalThis.editorManager;
		localStorage.clear();
	});

	it("never falls back to another open project when the chosen one closes", async () => {
		const a = { url: "file:///sdcard/a", title: "a" };
		const b = { url: "file:///sdcard/b", title: "b" };
		addedFolder.push(a, b);
		setProject(a.url);
		expect((await getWorkspace()).name).toBe("a");
		addedFolder.shift();
		await expect(getWorkspace()).rejects.toMatchObject({
			code: "project-missing",
			message: expect.stringContaining("Nothing was run"),
		});
		setProject(b.url);
		expect((await getWorkspace()).name).toBe("b");
		addedFolder.length = 0;
	});

	it("asks where to work when the user starts something and the chosen one was closed", async () => {
		addedFolder.push({ url: "file:///sdcard/b", title: "b" });
		setProject("file:///sdcard/a");
		select.mockRejectedValueOnce(new Error("cancelled"));
		await expect(askWorkspace()).rejects.toMatchObject({
			code: "project-missing",
		});
		select.mockResolvedValueOnce("file:///sdcard/b");
		expect((await askWorkspace()).name).toBe("b");
		expect(select.mock.lastCall[0]).toBe('"a" is closed. Work in:');
		expect((await askWorkspace()).name).toBe("b");
		expect(select).toHaveBeenCalledTimes(2);
		addedFolder.length = 0;
	});

	it("maps file URLs to paths inside Alpine", () => {
		expect(toTerminalPath("file:///storage/emulated/0/proj")).toBe(
			"/storage/emulated/0/proj",
		);
		expect(toTerminalPath("file:///data/user/0/app.id/files/public/web/")).toBe(
			"/public/web",
		);
		expect(
			toTerminalPath("file:///data/user/0/app.id/files/alpine/home/x"),
		).toBe("/home/x");
		expect(
			toTerminalPath("content://com.android.externalstorage/tree/x"),
		).toBeNull();
		expect(toTerminalPath("sftp://host/x")).toBeNull();
	});
});
