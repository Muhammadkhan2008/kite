import { beforeEach, describe, expect, it, vi } from "vitest";
import phoneEncodings from "../phoneEncodings";

const settings = vi.hoisted(() => ({ value: {} }));
vi.mock("lib/settings", () => ({ default: settings }));
vi.mock("dialogs/alert", () => ({ default: vi.fn() }));
vi.mock("lib/platform", () => ({
	default: { isIOS: false, localExecution: true },
}));
const disk = vi.hoisted(() => new Map());
vi.mock("fileSystem", async () => {
	const { decode, encode } = await import("utils/encodings");
	return {
		default: (url) => ({
			readFile: async (charset) =>
				charset ? decode(disk.get(url), charset) : disk.get(url),
			writeFile: async (text, charset) =>
				disk.set(url, await encode(text, charset || "UTF-8")),
			exists: async () => disk.has(url) || url === "file:///w",
			stat: async () => ({ isDirectory: false }),
		}),
	};
});
vi.mock("lib/checkFile", () => ({ default: vi.fn() }));
vi.mock("lib/openFile", () => ({ default: vi.fn() }));
vi.mock("lib/openFolder", () => ({ addedFolder: [] }));
vi.mock("lib/checkFiles", () => ({ default: { quietly: vi.fn() } }));
vi.mock("builtins/terminalRunner", () => ({ default: vi.fn() }));

const { encodingFor, encodingOf, readTextFile } = await import(
	"utils/textEncoding"
);
const { getTool } = await import("agent/tools");

const utf8 = (text) => new TextEncoder().encode(text).buffer;
const latin1 = (text) =>
	Uint8Array.from(text, (letter) => letter.charCodeAt(0)).buffer;
const read = (bytes) => readTextFile({ readFile: async () => bytes });

beforeEach(async () => {
	settings.value = { defaultFileEncoding: "UTF-8" };
	await phoneEncodings();
});

describe("opening a file", () => {
	it("reads older encodings with their letters", async () => {
		const { text, encoding } = await read(latin1("\xe9t\xe9 = 5\x80"));
		expect(text).toBe("été = 5€");
		expect(encoding).toBe("windows-1252");
	});

	it("takes UTF-8 as such, wherever a letter crosses a block", async () => {
		for (const setting of ["UTF-8", "auto"]) {
			settings.value.defaultFileEncoding = setting;
			for (let start = 505; start < 513; start++) {
				const text = `${"x".repeat(start)}${"سلام ہندی ".repeat(300)}`;
				expect((await read(utf8(text))).text).toBe(text);
			}
		}
	});

	it("keeps UTF-8 for a text with one broken letter", async () => {
		const bytes = new Uint8Array(utf8("سلام دنیا")).slice(0, -1);
		expect(await encodingOf(bytes.buffer)).toBe("UTF-8");
	});

	it("loses no byte of a file it does not know", async () => {
		const bytes = Uint8Array.from({ length: 255 }, (_, i) => i + 1);
		const { text, encoding } = await read(bytes.buffer);
		expect(Array.from(text, (it) => it.charCodeAt(0))).toEqual([...bytes]);
		expect(encoding).toBe("ISO-8859-1");
	});

	it("follows another choice in the settings", async () => {
		settings.value.defaultFileEncoding = "ISO-8859-1";
		expect(await encodingOf(utf8("سلام"))).toBe("ISO-8859-1");
	});
});

it("saves in the file's encoding unless that lacks a letter", async () => {
	expect(await encodingFor("café", "windows-1252")).toBe("windows-1252");
	expect(await encodingFor("café ✅", "windows-1252")).toBe("UTF-8");
	expect(await encodingFor("café ✅", "UTF-8")).toBe("UTF-8");
});

describe("the agent", () => {
	const URL = "file:///w/a.php";
	const run = (name, args) =>
		getTool(name).run(
			{ path: "a.php", ...args },
			{ workspace: { url: "file:///w", name: "w", terminalPath: "/w" } },
		);

	beforeEach(() => {
		globalThis.editorManager = { getFile: () => null, activeFile: null };
		disk.set(URL, latin1('$name = "\xe9t\xe9";\n$n = 1;\n'));
	});

	it("leaves the other letters of an old file as they are", async () => {
		expect(await run("read_file")).toContain("été");
		await run("edit_file", { old_text: "$n = 1;", new_text: "$n = 2;" });
		expect(new Uint8Array(disk.get(URL))).toEqual(
			new Uint8Array(latin1('$name = "\xe9t\xe9";\n$n = 2;\n')),
		);
	});

	it("changes to UTF-8 when it writes a letter the encoding lacks", async () => {
		await run("edit_file", { old_text: "$n = 1;", new_text: '$n = "✅";' });
		expect(new TextDecoder().decode(disk.get(URL))).toBe(
			'$name = "été";\n$n = "✅";\n',
		);
	});
});
