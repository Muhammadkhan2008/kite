import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../..");
const read = (file) => readFileSync(path.join(root, file), "utf8");
const require = createRequire(import.meta.url);
const MAIN = "platforms/android/app/src/main";

describe("what a public build must keep", () => {
	it("has release notes for its version and a higher build number than 1.7.0", () => {
		const { version, versionCode } = JSON.parse(read("package.json"));
		expect(versionCode).toBeGreaterThan(1041);
		const sections = read("CHANGELOG.md").match(/^## v.*$/gm);
		expect(sections.filter((line) => line === `## v${version}`)).toHaveLength(
			1,
		);
		expect(sections[0]).toBe(`## v${version}`);
	});

	it("keeps the app's data, with its keys, out of Android backups", () => {
		const manifest = read(`${MAIN}/AndroidManifest.xml`);
		expect(manifest).toContain('android:allowBackup="false"');
		expect(manifest).toContain('android:fullBackupContent="false"');
		expect(manifest).toContain(
			'android:dataExtractionRules="@xml/data_extraction_rules"',
		);
		expect(manifest).not.toContain("android:debuggable");
		const rules = read(`${MAIN}/res/xml/data_extraction_rules.xml`);
		for (const part of ["cloud-backup", "device-transfer"]) {
			const body = rules.split(`<${part}>`)[1].split(`</${part}>`)[0];
			for (const domain of ["root", "file", "database", "sharedpref"]) {
				expect(body).toContain(`<exclude domain="${domain}" />`);
			}
		}
	});

	it("ships every licence text the licences page opens", () => {
		const page = read("src/pages/legal/index.js");
		const files = [...page.matchAll(/\["([\w-]+)", "/g)].map(
			(match) => match[1],
		);
		expect(files.length).toBeGreaterThan(5);
		const made = { "acode-mit": "license.txt" };
		for (const file of files) {
			if (file === "web-packages") continue;
			expect(
				existsSync(path.join(root, made[file] || `licenses/${file}`)),
			).toBe(true);
		}
		expect(read("license.txt")).toMatch(
			/Copyright.*Foxdebug[\s\S]*Permission is hereby granted/,
		);
	});

	it("names the Alpine system and native programs inside the APK", () => {
		const list = read("licenses/android-libraries.md");
		for (const part of [
			"Alpine Linux 3.21.0",
			"BusyBox",
			"apk-tools",
			"musl",
			"OpenSSL",
			"libproot.so",
			"libaxs.so",
			"talloc",
		]) {
			expect(list).toContain(part);
		}
	});

	it("ships a terminal server that asks for a key, for every kind of phone", () => {
		for (const abi of ["arm64-v8a", "armeabi-v7a", "x86_64"]) {
			const file = path.join(
				root,
				`platforms/android/app/src/store/jniLibs/${abi}/libaxs.so`,
			);
			const bytes = readFileSync(file);
			expect(bytes.includes("AXS_KEY_FILE")).toBe(true);
			expect(bytes.includes("This server needs a key")).toBe(true);
			// It must not replace itself with the original from GitHub.
			expect(bytes.includes("/releases/latest")).toBe(false);
		}
	});

	it("lists the licence of every npm package the app may contain", () => {
		const text = require("../../dev/webLicenses")();
		const { dependencies } = JSON.parse(read("package.json"));
		for (const name of Object.keys(dependencies)) {
			expect(text).toMatch(
				new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\d`, "m"),
			);
		}
	});

	it("does not hold a signing key or a provider key", () => {
		const { stdout } = require("node:child_process").spawnSync(
			"git",
			["ls-files", "*.jks", "*.keystore", "*.p12", "release-key"],
			{ cwd: root, encoding: "utf8" },
		);
		expect(stdout).toBe("");
	});
});
