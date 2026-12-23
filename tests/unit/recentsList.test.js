import { beforeEach, expect, it, vi } from "vitest";

vi.mock("dialogs/select", () => ({ default: vi.fn() }));
vi.mock("utils/helpers", () => ({
	default: { parseJSON: (text) => (text ? JSON.parse(text) : null) },
}));
const { default: recents } = await import("lib/recents");

beforeEach(() => vi.stubGlobal("localStorage", {}));

it("opening something again does not push the oldest out", () => {
	for (let i = 0; i < 12; i++) {
		recents.addFile(`file:///${i}.js`);
		recents.addFolder(`file:///${i}/`, {});
	}
	expect(recents.files).toHaveLength(10);
	expect(recents.files.at(-1)).toBe("file:///2.js");
	recents.addFile("file:///11.js");
	recents.addFile("file:///7.js");
	recents.addFolder("file:///11", {});
	expect(recents.files).toHaveLength(10);
	expect(recents.files.slice(0, 3)).toEqual([
		"file:///7.js",
		"file:///11.js",
		"file:///10.js",
	]);
	expect(recents.files.at(-1)).toBe("file:///2.js");
	expect(recents.folders.map(({ url }) => url)).toHaveLength(10);
	expect(recents.folders.at(-1).url).toBe("file:///2");
});
