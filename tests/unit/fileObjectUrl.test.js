import { expect, it, vi } from "vitest";
import fileObjectUrl from "../../src/utils/fileObjectUrl";

const stat = { name: "", type: undefined };
vi.mock("fileSystem", () => ({
	default: () => ({
		stat: async () => stat,
		readFile: async () => new ArrayBuffer(4),
	}),
}));

it.each([
	["logo.svg", undefined, "image/svg+xml"],
	["تصویر.PNG", undefined, "image/png"],
	["1000024", "image/jpeg", "image/jpeg"],
	["1000024", undefined, ""],
])("gives %s its type", async (name, type, expected) => {
	Object.assign(stat, { name, type });
	const create = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:1");
	expect(await fileObjectUrl("file:///sdcard/a")).toBe("blob:1");
	expect(create.mock.lastCall[0].type).toBe(expected);
});
