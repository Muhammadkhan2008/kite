// @vitest-environment happy-dom
import tag from "html-tag-js";
import { beforeEach, expect, it, vi } from "vitest";

globalThis.tag = tag;
globalThis.DATA_STORAGE = "file:///data/";
const files = vi.hoisted(() => new Map());
vi.mock("dialogs/loader", () => ({ default: {} }));
vi.mock("utils/helpers", () => ({
	default: {
		toInternalUri: async (url) =>
			url.replace("file:///data/", "https://localhost/__files__/"),
	},
}));
vi.mock("fileSystem", () => ({
	default: (url) => ({
		exists: async () => files.has(url),
		readFile: async () => files.get(url),
		delete: async () => files.delete(url),
		createDirectory: async (name) => files.set(`${url}${name}`, "folder"),
		createFile: async (name, data) => {
			files.set(`${url}/${name}`, data);
			return `${url}/${name}`;
		},
	}),
}));

const { default: customFont } = await import("../../src/lib/customFont");
const { default: fonts } = await import("../../src/lib/fonts");

async function add(name, url, now) {
	vi.setSystemTime(now);
	const css = await customFont.css(name, await customFont.save(url));
	fonts.addCustom(name, css);
	return css;
}

beforeEach(() => {
	vi.useFakeTimers();
	files.clear();
	files.set("file:///sdcard/a.ttf", "AAA");
	files.set("file:///sdcard/b.ttf", "BBB");
});

it("keeps two fonts apart whose names have the same length in Urdu", async () => {
	const first = await add("فونٹ", "file:///sdcard/a.ttf", 1);
	const second = await add("خطاط", "file:///sdcard/b.ttf", 2);
	expect(first).not.toBe(second.replace("خطاط", "فونٹ"));
	fonts.remove("فونٹ");
	await customFont.removeFile(first);
	expect([...files.values()]).toEqual(["AAA", "BBB", "folder", "BBB"]);
});

it("keeps a file that another font still uses", async () => {
	const css = await add("One", "file:///sdcard/a.ttf", 3);
	fonts.addCustom("Two", css.replace("One", "Two"));
	fonts.remove("One");
	await customFont.removeFile(css);
	expect(files.has("file:///data/fonts/font-3.ttf")).toBe(true);
	fonts.remove("Two");
	await customFont.removeFile(css);
	expect(files.has("file:///data/fonts/font-3.ttf")).toBe(false);
});

it("allows only names that fit into the CSS", () => {
	expect(customFont.suggestName("It's {my} Font.woff2")).toBe("Its my Font");
	for (const name of ["3270 Nerd", "فونٹ"]) {
		expect(customFont.NAME.test(name)).toBe(true);
	}
	for (const name of ["It's", "", "  ", "a}b"]) {
		expect(customFont.NAME.test(name)).toBe(false);
	}
});

it("draws plain letters with the default editor font", () => {
	expect(fonts.get("Roboto Mono")).not.toContain("unicode-range");
});
