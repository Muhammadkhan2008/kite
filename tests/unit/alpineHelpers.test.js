import { spawnSync } from "node:child_process";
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
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const source = readFileSync(
	new URL(
		"../../platforms/android/app/src/main/assets/init-alpine.sh",
		import.meta.url,
	),
	"utf8",
);
const between = (begin, end) => {
	const start = source.indexOf(begin) + begin.length;
	return source.slice(start, source.indexOf(end, start));
};
const kiteInstall = between(
	`cat <<'INSTALL' > "$ALPINE_ROOT/usr/local/bin/kite-install"\n`,
	"INSTALL\n",
);
const functions = between("_kite_preexec() {", "# Only Android storage needs");
const notFound = between("command_not_found_handle() {", "\n}\n");

/** An Alpine package manager that knows python3 and fails as told. */
const APK = `#!/bin/sh
echo "$*" >> "$ROOT/apk.log"
have() { [ -e "$ROOT/installed" ]; }
case "$*" in
	"search -x python3") echo python3-3.12.16-r0 ;;
	"search -x cmd:pyk") echo python3-3.12.16-r0 ;;
	"info -e python3") have ;;
	"add python3")
		[ "$FAILS" = download ] && { echo "ERROR: python3: IO ERROR"; exit 1; }
		[ "$FAILS" = old-list ] && ! grep -q "^update" "$ROOT/apk.log" && exit 1
		touch "$ROOT/installed"
		printf '#!/bin/sh\\necho "pyk $*"\\n' > "$ROOT/bin/pyk"
		chmod +x "$ROOT/bin/pyk"
		case "$FAILS" in part*) echo "1 error; 142 MiB in 54 packages"; exit 1 ;; esac
		exit 0 ;;
	fix) [ "$FAILS" != part-for-good ] ;;
	update) ;;
	*) exit 1 ;;
esac`;

let root;
const file = (name, text) => {
	writeFileSync(join(root, name), text);
	chmodSync(join(root, name), 0o755);
};
const bash = (script, fails = "") => {
	const env = { ROOT: root, HOME: join(root, "home"), FAILS: fails };
	env.PATH = `${root}/bin:${process.env.PATH}`;
	const { stdout, stderr, status } = spawnSync("bash", ["-c", script], {
		env,
		input: "y\n",
		encoding: "utf8",
	});
	return { said: stdout + stderr, status };
};
const calls = () => readFileSync(join(root, "apk.log"), "utf8");

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "kite-alpine-"));
	mkdirSync(join(root, "bin"));
	mkdirSync(join(root, "home"));
	file("bin/apk", APK);
	file("bin/kite-install", kiteInstall);
});
afterEach(() => rmSync(root, { recursive: true }));

describe("kite-install", () => {
	it("finds the package of a command", () => {
		expect(bash("kite-install pyk")).toEqual({ said: "", status: 0 });
		expect(calls()).toContain("add python3\n");
	});

	it("repairs a package that came with an error", () => {
		const { said, status } = bash("kite-install python3", "part");
		expect(status).toBe(0);
		expect(said).toContain("Repairing it once");
		expect(calls()).toContain("\nfix\n");
		expect(said).not.toContain("still reports");
	});

	it("does not call a program missing that is there", () => {
		const { said, status } = bash("kite-install python3", "part-for-good");
		expect(status).toBe(0);
		expect(said).toContain("It may work anyway");
	});

	it("gets a fresh list when the old one names packages that are gone", () => {
		expect(bash("kite-install python3", "old-list").status).toBe(0);
		expect(existsSync(join(root, "installed"))).toBe(true);
	});

	it("says what to do when nothing was installed", () => {
		const { said, status } = bash("kite-install python3", "download");
		expect(status).toBe(1);
		expect(said).toContain("Check the internet");
		expect(bash("kite-install nosuch").said).toContain(
			"No Alpine package for 'nosuch'",
		);
	});
});

describe("a command that is not installed", () => {
	const ask = (fails) =>
		bash(
			`handle() {${notFound.replaceAll(/\[ -t [01] \]/g, "true")}\n}\nhandle pyk -c "1 + 1"`,
			fails,
		);

	it("runs after its package came, also with an error in one file", () => {
		for (const fails of ["", "part", "part-for-good"]) {
			const { said, status } = ask(fails);
			expect(said).toContain("'pyk' is not installed");
			expect(said).toMatch(/pyk -c 1 \+ 1\n/);
			expect(status).toBe(0);
			rmSync(join(root, "bin/pyk"));
			rmSync(join(root, "installed"));
		}
	});

	it("stays unknown when nothing could be installed", () => {
		const { said, status } = ask("download");
		expect(status).toBe(127);
		expect(said).toContain("was not installed");
	});
});

describe("a project in the phone's storage", () => {
	/** The storage is a folder of the test here. */
	const shell = (script) =>
		bash(
			`_kite_preexec() {${functions}`.replaceAll(
				/(^|[ |"])\/(sdcard|storage)/gm,
				`$1${root}/$2`,
			) + `\n${script}`,
		);
	beforeEach(() => {
		const project = join(root, "storage/emulated/0/shop");
		mkdirSync(join(project, "node_modules/vite"), { recursive: true });
		writeFileSync(join(project, "node_modules/vite/a.js"), "");
		writeFileSync(join(project, "package.json"), "{}");
	});

	it("is copied to Kite's storage, without its packages", () => {
		const { said, status } = shell(
			"cd $ROOT/storage/emulated/0/shop; kite-home && pwd && ls; cd $ROOT/storage/emulated/0/shop; kite-home; pwd",
		);
		expect(status).toBe(0);
		expect(said).toContain(`${root}/home/shop\npackage.json\n`);
		expect(said.trim().split("\n").at(-1)).toBe(`${root}/home/shop-2`);
		expect(existsSync(join(root, "storage/emulated/0/shop/node_modules"))).toBe(
			true,
		);
	});

	it("is not mistaken for the whole storage", () => {
		for (const folder of ["storage", "storage/emulated/0"]) {
			const { said, status } = shell(`cd $ROOT/${folder}; kite-home`);
			expect(status).toBe(1);
			expect(said).toContain("This is the whole storage");
		}
		expect(existsSync(join(root, "home/0"))).toBe(false);
	});

	it("gets one hint before npm fails there", () => {
		const hints = (folder, command) =>
			shell(
				`check_binary_execution() { :; }; npm() { :; }; python3() { :; }; trap _kite_preexec DEBUG; cd ${folder}; ${command}; ${command}`,
			).said.split("kite-home").length - 1;
		const project = "$ROOT/storage/emulated/0/shop";
		expect(hints(project, "npm install")).toBe(1);
		expect(hints(project, "python3 -m venv .venv")).toBe(1);
		expect(hints(project, "npm install -g serve")).toBe(0);
		expect(hints(project, "npm test")).toBe(0);
		expect(hints("$ROOT/home", "npm install")).toBe(0);
	});
});
