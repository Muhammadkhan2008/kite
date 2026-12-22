// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";

const { default: ollama } = await import("ai/ollama");

function answer(...lines) {
	vi.stubGlobal("fetch", async (url) =>
		url.endsWith("/api/version")
			? new Response("{}")
			: new Response(lines.map((line) => JSON.stringify(line)).join("\n")),
	);
}
const layer = { status: "pulling abc", total: 100, completed: 40 };

afterEach(() => vi.unstubAllGlobals());

it("reports a model as downloaded when Ollama says so", async () => {
	const seen = [];
	answer(layer, { status: "verifying" }, { status: "success" });
	await ollama.pull("qwen", (progress, status) =>
		seen.push([progress, status]),
	);
	expect(seen).toEqual([
		[0.4, "pulling abc"],
		[null, "verifying"],
		[null, "success"],
	]);
});

it("does not call a download complete that stopped in the middle", async () => {
	answer(layer);
	await expect(ollama.pull("qwen", () => {})).rejects.toThrow(
		/stopped before it was complete/,
	);
});
