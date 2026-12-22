// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const written = vi.hoisted(() => []);
vi.mock("fileSystem", () => ({
	default: (folder) => ({
		createFile: async (name, text) => written.push({ folder, name, text }),
	}),
}));
vi.mock("ai/config", () => ({
	default: {
		hasKey: () => true,
		getKey: () => "dummy-key",
		activeProvider: () => ({ id: "openai" }),
		baseUrlOf: () => "",
		value: { models: {} },
	},
}));
vi.mock("lib/alpine", async (original) => ({
	...(await original()),
	ensureAlpine: async () => {},
}));
vi.mock("components/toast", () => ({ default: vi.fn() }));

const SHARED = "file:///storage/emulated/0/Android/data/com.kite.editor/files/";
const PRIVATE = "file:///data/user/0/com.kite.editor/files/";

beforeEach(() => {
	written.length = 0;
	vi.stubGlobal("DATA_STORAGE", SHARED);
	vi.stubGlobal("Bridge", { file: { dataDirectory: PRIVATE } });
});

describe("keys for a command in the terminal", () => {
	it("are never written to storage other apps can read (Android 10 and older)", async () => {
		const { default: runner } = await import("agentCli/runner");
		const { default: clis } = await import("agentCli/clis");
		const { default: vault } = await import("devTools/vault");
		const codex = clis.find((cli) => cli.id === "codex");
		const command = await runner.terminalCommand(codex, "/public");
		const tokenFile = await vault.writeTokenFile("github");
		expect(written).toHaveLength(2);
		expect(written[0].text).toContain("dummy-key");
		expect(written.map(({ folder }) => folder)).toEqual([PRIVATE, PRIVATE]);
		expect(command).toContain(
			`rm -f '/data/user/0/com.kite.editor/files/${written[0].name}'`,
		);
		expect(tokenFile).toMatch(/^\/data\/user\/0\//);
	});
});

describe("the user's home in the terminal", () => {
	it("is one folder under its three names", async () => {
		// The binds in init-sandbox.sh are the truth.
		const sandbox = readFileSync(
			"platforms/android/app/src/main/assets/init-sandbox.sh",
			"utf8",
		);
		for (const name of ["public", "home", "root"]) {
			expect(sandbox).toContain(`-b $PREFIX/public:/${name}"`);
		}
		const { fromTerminalPath } = await import("utils/terminalPath");
		const url = `${PRIVATE}public/my-app/index.html`;
		expect(fromTerminalPath("/public/my-app/index.html")).toBe(url);
		expect(fromTerminalPath("/root/my-app/index.html")).toBe(url);
		expect(fromTerminalPath("/home/my-app/index.html")).toBe(url);
		expect(fromTerminalPath("/rootfs/x")).toBe(`${PRIVATE}alpine/rootfs/x`);
		expect(fromTerminalPath("/etc/hosts")).toBe(`${PRIVATE}alpine/etc/hosts`);
	});
});
