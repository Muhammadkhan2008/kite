import helpers from "utils/helpers";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("fileSystem", () => ({ default: vi.fn() }));
vi.mock("dialogs/alert", () => ({ default: vi.fn() }));
vi.mock("lib/adRewards", () => ({ default: {} }));
vi.mock("lib/config", () => ({ default: {} }));
vi.mock("lib/fileIcons", () => ({ default: {} }));
vi.mock("lib/startAd", () => ({}));

describe("what an error says", () => {
	beforeEach(() => {
		vi.stubGlobal("strings", {
			"an error occurred": "An error occurred",
			"error-storage-access": "Turn on All files access",
			"error-no-space": "Not enough space",
		});
	});

	it("uses the message of a native file error, which is no Error", () => {
		const refused = { code: 2, message: "Security error" };
		expect(helpers.errorMessage(refused)).toBe("Security error");
		expect(helpers.errorMessage({ code: 1 })).toBe("An error occurred");
		expect(helpers.errorMessage(new Error("broken"))).toBe("broken");
	});

	it("says what to do when Android refuses a folder or the phone is full", () => {
		expect(helpers.friendlyErrorMessage("Security error")).toBe(
			"Turn on All files access",
		);
		expect(helpers.friendlyErrorMessage("No space left on device")).toBe(
			"Not enough space",
		);
	});
});
