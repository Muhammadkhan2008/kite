// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";

vi.mock("fileSystem", () => ({ default: vi.fn() }));
vi.mock("lib/openFolder", () => ({ addedFolder: [] }));
vi.mock("ai/config", () => ({
	default: { activeModel: () => "qwen/qwen-2.5-coder-32b-instruct" },
}));

import { affordableTokens, friendlyError } from "agent/adapters";
import { toTerminalPath } from "agent/workspace";

describe("terminal paths", () => {
	it("maps phone storage picked with the folder picker to /sdcard", () => {
		expect(
			toTerminalPath(
				"content://com.android.externalstorage.documents/tree/primary%3Ajoker::primary:joker/antigravity/index.py",
			),
		).toBe("/sdcard/joker/antigravity/index.py");
		expect(
			toTerminalPath(
				"content://com.android.externalstorage.documents/tree/primary%3Ajoker%2Fantigravity",
			),
		).toBe("/sdcard/joker/antigravity");
		expect(
			toTerminalPath(
				"content://com.android.externalstorage.documents/tree/1A2B-3C4D%3A::1A2B-3C4D:code/a.c",
			),
		).toBe("/storage/1A2B-3C4D/code/a.c");
	});

	it("keeps file paths and rejects remote ones", () => {
		expect(toTerminalPath("file:///sdcard/a/b.py")).toBe("/sdcard/a/b.py");
		expect(toTerminalPath("sftp://host/a.py")).toBeNull();
		expect(toTerminalPath("content://com.other.provider/x")).toBeNull();
	});
});

describe("agent provider errors", () => {
	const provider = { name: "OpenRouter" };

	it("retries with what the credit can pay for", () => {
		const message =
			"This request requires more credits, or fewer max_tokens. You requested up to 4096 tokens, but can only afford 3965.";
		expect(affordableTokens(402, message)).toBe(3568);
		expect(affordableTokens(400, message)).toBe(0);
		expect(affordableTokens(402, "can only afford 100")).toBe(0);
	});

	it("explains models without tool support", () => {
		const text = friendlyError(
			404,
			'No endpoints found that support tool use. Try disabling "list_files".',
			provider,
		);
		expect(text).toContain("cannot use tools");
		expect(text).toContain("qwen/qwen-2.5-coder-32b-instruct");
	});

	it("keeps the provider message for other errors", () => {
		expect(friendlyError(500, "boom", provider)).toBe("500: boom");
		// A gateway's answer for a model that it does not have.
		expect(friendlyError(503, "Try again shortly.", provider)).toMatch(
			/^503: Try again shortly\. .*may not be available there: pick another model/,
		);
		expect(friendlyError(401, "Invalid key", provider)).toContain(
			"401: Invalid key",
		);
	});
});
