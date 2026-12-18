import { describe, expect, it, vi } from "vitest";

vi.mock("fileSystem", () => ({ default: vi.fn() }));
vi.mock("lib/openFolder", () => ({ addedFolder: [] }));

const { resolvePath, toTerminalPath } = await import("agent/workspace");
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

	it("refuses paths that leave the workspace", () => {
		expect(() => resolvePath(workspace, "../secret")).toThrow(/escapes/);
		expect(() => resolvePath(workspace, "a/../../x")).toThrow(/escapes/);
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
