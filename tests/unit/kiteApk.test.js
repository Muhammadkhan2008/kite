import { spawnSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { APK_BUILDER } from "../../src/native/terminal/apkBuilder";

const files = vi.hoisted(() => new Map());
vi.mock("fileSystem", () => ({
	default: (url) => ({
		readFile: async () => files.get(url),
		delete: async () => {
			if (!files.delete(url)) throw new Error("no such file");
		},
		createFile: async (name, data) => files.set(`${url}${name}`, data),
	}),
}));

const ASSETS = join(
	import.meta.dirname,
	"../../platforms/android/app/src/main/assets",
);
const CODE = join(ASSETS, "kite-apk");
let dir;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "kite-apk-test-"));
});
afterEach(() => rmSync(dir, { recursive: true }));

it("brings every file of the builder to the terminal", () => {
	expect([...APK_BUILDER].sort()).toEqual(readdirSync(CODE).sort());
	const start = readFileSync(join(ASSETS, "init-alpine.sh"), "utf8");
	const part = start.slice(
		start.indexOf("# The kite-apk command"),
		start.indexOf("# Create initrc if it doesn't exist"),
	);
	const root = join(dir, "alpine");
	mkdirSync(join(root, "usr/local/bin"), { recursive: true });
	for (const name of APK_BUILDER) {
		writeFileSync(
			join(dir, `kite-apk-${name}`),
			readFileSync(join(CODE, name)),
		);
	}
	const env = { ...process.env, PREFIX: dir, ALPINE_ROOT: root };
	expect(spawnSync("sh", ["-e", "-c", part], { env }).status).toBe(0);
	const share = join(root, "usr/local/share/kite-apk");
	expect(readdirSync(share).sort()).toEqual([...APK_BUILDER].sort());
	const help = spawnSync("bash", [join(root, "usr/local/bin/kite-apk")], {
		env: { ...env, KITE_APK_CODE: share },
		encoding: "utf8",
	});
	expect(help.stdout).toContain("kite-apk build [folder]");
});

it("downloads nothing without a yes, and keeps nothing that is not exact", () => {
	const bin = join(dir, "bin");
	mkdirSync(bin);
	const put = (name, body) =>
		writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
	put("javac", "exit 0");
	put(
		"wget",
		'echo wget >> "$LOG"; while [ "$1" != -O ]; do shift; done; echo wrong > "$2"',
	);
	const run = (...words) =>
		spawnSync("bash", [join(CODE, "kite-apk.sh"), ...words], {
			env: {
				...process.env,
				PATH: `${bin}:${process.env.PATH}`,
				LOG: join(dir, "log"),
				KITE_APK_CODE: CODE,
				KITE_APK_PARTS: join(dir, "parts"),
			},
			encoding: "utf8",
		});
	expect(run("setup").stderr).toContain("kite-apk setup --yes");
	expect(existsSync(join(dir, "log"))).toBe(false);
	const result = run("setup", "--yes");
	expect(result.status).toBe(1);
	expect(result.stderr).toContain("r8.jar could not be downloaded");
	expect(readdirSync(join(dir, "parts"))).toEqual([]);
});

it.each([
	["web", "index.html"],
	["java", "java/com/example/mytodoapp/MainActivity.java"],
	["kotlin", "java/com/example/mytodoapp/MainActivity.kt"],
])("starts a %s app and never writes over a folder", (kind, main) => {
	const run = () =>
		spawnSync("bash", [join(CODE, "kite-apk.sh"), "new", kind, "My Todo-App"], {
			cwd: dir,
			env: { ...process.env, KITE_APK_CODE: CODE },
			encoding: "utf8",
		});
	expect(run().status).toBe(0);
	const file = join(dir, "My Todo-App", main);
	expect(readFileSync(file, "utf8")).not.toMatch(/\$(ID|LABEL)/);
	if (kind === "web") {
		const settings = join(dir, "My Todo-App/kite-app.json");
		expect(JSON.parse(readFileSync(settings, "utf8"))).toMatchObject({
			name: "My Todo App",
			id: "com.example.mytodoapp",
		});
	}
	writeFileSync(file, "mine");
	expect(run().stderr).toContain("already exists and is not empty");
	expect(readFileSync(file, "utf8")).toBe("mine");
});

it("gives Android's installer a real file and passes its answer on", async () => {
	const { default: installApk } = await import("lib/installApk");
	const system = { installApk: vi.fn((_file, done) => done()) };
	vi.stubGlobal("system", system);
	vi.stubGlobal("CACHE_STORAGE", "file:///cache/");
	await installApk("file:///public/a.apk");
	expect(system.installApk.mock.calls[0][0]).toBe("file:///public/a.apk");

	files.set("content://tree/a.apk", "bytes");
	await installApk("content://tree/a.apk");
	expect(system.installApk.mock.calls[1][0]).toBe("file:///cache/install.apk");
	expect(files.get("file:///cache/install.apk")).toBe("bytes");

	system.installApk = (_file, _done, fail) => fail("needs-permission");
	await expect(installApk("file:///public/a.apk")).rejects.toThrow(
		'Allow "Install unknown apps"',
	);
	vi.unstubAllGlobals();
});
