// @vitest-environment happy-dom
import usesPrivateStorage from "lib/privateStorage";
import { beforeEach, expect, it } from "vitest";

beforeEach(() => localStorage.clear());

it("keeps a new install out of shared storage, also after updates", () => {
	expect(usesPrivateStorage()).toBe(true);
	localStorage.versionCode = "1042";
	expect(usesPrivateStorage()).toBe(true);
});

it("leaves an older install where its files are", () => {
	localStorage.versionCode = "1041";
	expect(usesPrivateStorage()).toBe(false);
});
