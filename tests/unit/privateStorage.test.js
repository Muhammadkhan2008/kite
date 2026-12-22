// @vitest-environment happy-dom
import usesPrivateStorage from "lib/privateStorage";
import { beforeEach, expect, it } from "vitest";

beforeEach(() => localStorage.clear());

it("keeps a new install on Android 10 and older out of shared storage, also after updates", () => {
	expect(usesPrivateStorage(29)).toBe(true);
	localStorage.versionCode = "1042";
	expect(usesPrivateStorage(29)).toBe(true);
	expect(usesPrivateStorage(30)).toBe(true);
});

it("leaves an older install where its files are", () => {
	localStorage.versionCode = "1041";
	expect(usesPrivateStorage(29)).toBe(false);
});

it("changes nothing on Android 11 and newer, where that folder is private anyway", () => {
	expect(usesPrivateStorage(34)).toBe(false);
});
