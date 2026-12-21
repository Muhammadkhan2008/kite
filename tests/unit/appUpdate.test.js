// @vitest-environment happy-dom
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const files = vi.hoisted(() => new Map());
const shown = vi.hoisted(() => ({ alerts: [], confirm: true }));

vi.mock("fileSystem", () => ({
	default: (url) => ({
		readFile: async () => files.get(url).buffer,
		delete: async () => files.delete(url),
	}),
}));
vi.mock("dialogs/alert", () => ({
	default: (title, text) => shown.alerts.push(text),
}));
vi.mock("dialogs/confirm", () => ({ default: async () => shown.confirm }));
vi.mock("dialogs/loader", () => ({
	default: { create: () => ({ setMessage() {}, destroy() {} }) },
}));
vi.mock("lib/settings", () => ({
	default: { value: { checkForAppUpdates: true } },
}));

const { default: appUpdate } = await import("lib/appUpdate");

const APK = new Uint8Array([80, 75, 3, 4, 1, 2, 3, 4, 5]);
const manifest = (extra = {}) => ({
	version: "1.7.0",
	versionCode: 1041,
	notes: "New review card",
	apk: {
		url: "https://github.com/Muhammadkhan2008/kite/releases/download/v1.7.0/Kite-1.7.0.apk",
		sha256: createHash("sha256").update(APK).digest("hex"),
		size: APK.length,
	},
	...extra,
});

let installed;
beforeEach(() => {
	files.clear();
	shown.alerts = [];
	shown.confirm = true;
	installed = [];
	localStorage.clear();
	vi.stubGlobal("CACHE_STORAGE", "file:///cache/");
	vi.stubGlobal("BuildInfo", { versionCode: 1040 });
	vi.stubGlobal("system", {
		installApk: (file, ok) => {
			installed.push(file);
			ok();
		},
	});
});
afterEach(() => vi.unstubAllGlobals());

function serve(feed, body = APK) {
	vi.stubGlobal("Bridge", {
		http: {
			sendRequest: (url, options, ok) =>
				ok({ status: 200, data: JSON.stringify(feed) }),
			downloadFile: (url, params, headers, file, ok) => {
				files.set(file, body);
				ok();
			},
		},
	});
}

describe("app updates", () => {
	it("accepts only complete manifests that point at Kite's releases", () => {
		expect(appUpdate.checkManifest(manifest()).versionCode).toBe(1041);
		const bad = [
			manifest({ versionCode: "1041" }),
			manifest({
				apk: { ...manifest().apk, url: "https://evil.example/k.apk" },
			}),
			manifest({ apk: { ...manifest().apk, sha256: "abc" } }),
			manifest({ apk: { ...manifest().apk, size: 0 } }),
		];
		for (const item of bad) {
			expect(() => appUpdate.checkManifest(item)).toThrow(/not from Kite/);
		}
	});

	it("downloads, verifies the checksum and opens the installer", async () => {
		serve(manifest());
		await appUpdate.check({ manual: true });
		expect(installed).toEqual(["file:///cache/Kite-1.7.0.apk"]);
		expect(shown.alerts).toEqual([]);
	});

	it("refuses a download whose checksum does not match, and deletes it", async () => {
		serve(manifest(), new Uint8Array([80, 75, 3, 4, 9, 9, 9, 9, 9]));
		await appUpdate.check({ manual: true });
		expect(installed).toEqual([]);
		expect(shown.alerts[0]).toMatch(/does not match its SHA-256/);
		expect(files.size).toBe(0);
	});

	it("says up to date when the installed build is current", async () => {
		vi.stubGlobal("BuildInfo", { versionCode: 1041 });
		serve(manifest());
		await appUpdate.check({ manual: true });
		expect(shown.alerts).toEqual(["Kite is up to date."]);
	});

	it("checks automatically at most once a day and remembers Later", async () => {
		serve(manifest());
		shown.confirm = false;
		await appUpdate.check();
		expect(installed).toEqual([]);
		localStorage.removeItem("kite.update.lastCheck");
		shown.confirm = true;
		await appUpdate.check();
		expect(installed).toEqual([]);
	});

	it("explains the install permission when Android asks for it", async () => {
		serve(manifest());
		vi.stubGlobal("system", {
			installApk: (file, ok, fail) => fail("needs-permission"),
		});
		await appUpdate.check({ manual: true });
		expect(shown.alerts[0]).toMatch(/Install unknown apps/);
	});
});
