// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";

// Its protected window.fetch can never be removed again, also not by Vitest.
vi.mock("lib/apiFetch", () => ({ default: vi.fn() }));

describe("an old Android WebView", () => {
	const original = globalThis.crypto;
	afterEach(() => {
		Object.defineProperty(window, "crypto", {
			value: original,
			configurable: true,
		});
	});

	it("gets crypto.randomUUID, which saving in the terminal's folders needs", async () => {
		const old = { getRandomValues: (bytes) => original.getRandomValues(bytes) };
		Object.defineProperty(window, "crypto", { value: old, configurable: true });
		vi.resetModules();
		await import("lib/polyfill");
		const made = new Set(Array.from({ length: 200 }, () => old.randomUUID()));
		expect(made.size).toBe(200);
		for (const id of made) {
			expect(id).toMatch(
				/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
			);
		}
	});
});
