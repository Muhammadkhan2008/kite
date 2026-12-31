import { execFileSync } from "node:child_process";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";

const SANDBOX = join(
	import.meta.dirname,
	"../../platforms/android/app/src/main/assets/init-sandbox.sh",
);
const LINUX = ["alpine", "public", "tmp", "axs", "axs-key", "init-alpine.sh"];
/** Here under one name only, see the second test. */
const RENAMED = ["axs", "public"];
const KITES_OWN = [
	"plugins",
	"settings.json",
	".key-bindings.json",
	"init-sandbox.sh",
];

let app;
let files;

beforeEach(() => {
	app = mkdtempSync(join(tmpdir(), "kite-app-"));
	files = join(app, "files");
	for (const name of [...LINUX, ...KITES_OWN, "kite-apk-make.sh"]) {
		if (name.includes(".") || name.startsWith("axs")) {
			mkdirSync(files, { recursive: true });
			writeFileSync(join(files, name), "");
		} else mkdirSync(join(files, name), { recursive: true });
	}
	mkdirSync(join(app, "shared_prefs"));
	mkdirSync(join(app, "lib"));
});

afterEach(() => rmSync(app, { recursive: true, force: true }));

it("shows programs in the terminal Linux and the user's files, not Kite's own", () => {
	const { args } = start("echo hi");
	const shown = args
		.filter((_, index) => args[index - 1] === "-b")
		.map((bind) => bind.split(":")[0]);
	for (const name of [...LINUX, "kite-apk-make.sh", "pid", "run/axs"]) {
		if (!RENAMED.includes(name)) expect(shown).toContain(join(files, name));
	}
	// The failsafe terminal runs the real axs outside of Linux.
	expect(shown).not.toContain(join(files, "axs"));
	const secret = [...KITES_OWN.map((name) => join(files, name))];
	secret.push(join(app, "shared_prefs"), join(app, "app_webview"));
	for (const path of secret) {
		// A folder above it would show it too.
		const by = shown.filter((it) => path === it || path.startsWith(`${it}/`));
		expect(by).toEqual([]);
	}
	expect(shown).not.toContain("/data");
	expect(args.slice(-2)).toEqual(["echo", "hi"]);
});

it("calls the user's folder /public and starts in the same folder", () => {
	const shop = join(files, "public/my shop");
	mkdirSync(shop);
	const { args } = start("echo hi", 0, shop);
	expect(args[args.indexOf("-w") + 1]).toBe("/public/my shop");
	// With a second name programs get that one, which `kite .` refuses.
	expect(args).not.toContain(join(files, "public"));
	const other = start("echo hi", 0, app).args;
	expect(other[other.indexOf("-w") + 1]).toBe("/public");
});

it("remembers that Linux is set up, which it cannot write from the inside", () => {
	expect(start("--installing", 1).status).toBe(1);
	expect(existsSync(join(files, ".configured"))).toBe(false);
	expect(start("--installing").status).toBe(0);
	expect(existsSync(join(files, ".configured"))).toBe(true);
});

/** Runs the script the way Kite does, with a proot that only notes its arguments. */
function start(words, exit = 0, cwd = files) {
	const proot = join(app, "lib/libproot.so");
	const seen = join(app, "seen");
	writeFileSync(
		proot,
		`#!/bin/bash\nprintf '%s\\n' "$@" > '${seen}'\nexit ${exit}\n`,
	);
	chmodSync(proot, 0o755);
	const env = { PATH: process.env.PATH, PREFIX: files };
	env.NATIVE_DIR = join(app, "lib");
	let status = 0;
	try {
		execFileSync("bash", ["-c", `source '${SANDBOX}' ${words}; exit`], {
			env,
			cwd,
		});
	} catch (error) {
		status = error.status;
	}
	return { status, args: readFileSync(seen, "utf8").trim().split("\n") };
}
