import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let home;
/** Runs the commands with this computer's shell, as Android would. */
const execute = vi.hoisted(() => vi.fn());
execute.mockImplementation(
	(command) =>
		new Promise((resolve, reject) => {
			const env = { ...process.env, PREFIX: home };
			execFile("sh", ["-c", command], { env }, (error, out, err) =>
				error ? reject(err.trim() || error.message) : resolve(out.trim()),
			);
		}),
);
vi.mock("../../src/native/terminal/Executor", () => ({ default: { execute } }));
const linux = await import("../../src/native/terminal/backup");

const at = (name) => path.join(home, name);
const has = (name) => fs.existsSync(at(name));
const read = (name) => fs.readFileSync(at(name), "utf8");

beforeEach(() => {
	home = fs.mkdtempSync(path.join(os.tmpdir(), "kite backup-"));
	for (const folder of [
		"alpine/bin",
		"alpine/etc",
		"alpine/proc",
		"alpine/tmp",
		".downloaded",
		".extracted",
		".configured",
		"public",
	])
		fs.mkdirSync(at(folder), { recursive: true });
	fs.writeFileSync(at("alpine/bin/busybox"), "busybox");
	fs.writeFileSync(at("alpine/etc/packages"), "old packages");
	fs.writeFileSync(at("alpine/tmp/junk"), "junk");
	fs.writeFileSync(at("public/mine.txt"), "mine");
	fs.symlinkSync("alpine/bin/busybox", at("axs"));
});

afterEach(() => {
	execFileSync("chmod", ["-R", "u+rwX", home]);
	fs.rmSync(home, { recursive: true, force: true });
});

describe("a backup of Linux", () => {
	it("brings back what was installed when it was made", async () => {
		expect(await linux.pack()).toBe("aterm_backup.tar");
		fs.writeFileSync(at("alpine/etc/packages"), "new packages");
		fs.writeFileSync(at("alpine/bin/added"), "added");
		fs.writeFileSync(at("public/mine.txt"), "mine, changed");
		await linux.unpack();
		expect(read("alpine/etc/packages")).toBe("new packages");
		await linux.replace();
		expect(read("alpine/etc/packages")).toBe("old packages");
		expect(has("alpine/bin/added")).toBe(false);
		expect(has("alpine/tmp/junk")).toBe(false);
		expect(has(".configured")).toBe(true);
		expect(fs.readlinkSync(at("axs"))).toBe("alpine/bin/busybox");
		expect(read("public/mine.txt")).toBe("mine, changed");
		expect([has("restored"), has("replaced")]).toEqual([false, false]);
	});

	it.each([
		["a damaged archive", () => fs.writeFileSync(at("aterm_backup.tar"), "x")],
		["no archive", () => {}],
		[
			"half an archive",
			async () => {
				fs.writeFileSync(at("alpine/bin/large"), "x".repeat(200000));
				await linux.pack();
				fs.truncateSync(at("aterm_backup.tar"), 100000);
			},
		],
		[
			"another tar file",
			() =>
				execute('cd "$PREFIX" && tar -cf aterm_backup.tar -C public mine.txt'),
		],
	])("changes nothing with %s", async (kind, prepare) => {
		await prepare();
		await expect(linux.unpack()).rejects.toMatch(/backup/i);
		expect(read("alpine/etc/packages")).toBe("old packages");
		expect(has("restored")).toBe(false);
	});

	it("fails instead of leaving half an archive", async () => {
		fs.rmSync(at(".configured"), { recursive: true });
		await expect(linux.pack()).rejects.toMatch(/configured/);
		expect(has("aterm_backup.tar")).toBe(false);
	});

	it("puts back the old Linux when Android ended Kite in between", async () => {
		await linux.pack();
		fs.mkdirSync(at("replaced"));
		fs.renameSync(at("alpine"), at("replaced/alpine"));
		fs.writeFileSync(at("aterm_backup.tar"), "damaged");
		await expect(linux.unpack()).rejects.toMatch(/backup/i);
		expect(read("alpine/etc/packages")).toBe("old packages");
	});
});

it("removes Linux, also folders without write permission, and keeps the user's files", async () => {
	fs.mkdirSync(at("alpine/go/mod"), { recursive: true });
	fs.writeFileSync(at("alpine/go/mod/file"), "");
	fs.chmodSync(at("alpine/go/mod"), 0o555);
	await linux.remove();
	expect(fs.readdirSync(home)).toEqual(["public"]);
	expect(read("public/mine.txt")).toBe("mine");
});
