// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";

const alpine = vi.hoisted(() => ({ start: vi.fn(), capture: vi.fn() }));
vi.mock("lib/alpine", () => ({ ...alpine, ensureAlpine: async () => {} }));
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

it("knows the models of an Ollama that is stopped", async () => {
	vi.stubGlobal("fetch", () => Promise.reject(new TypeError("refused")));
	alpine.capture.mockResolvedValue({
		output:
			"./registry.ollama.ai/library/llama3.2/1b\n./registry.ollama.ai/me/own/latest\n./hf.co/org/repo-GGUF/Q4_K_M\n",
	});
	const names = (await ollama.models()).map(({ name }) => name);
	expect(names).toEqual([
		"llama3.2:1b",
		"me/own:latest",
		"hf.co/org/repo-GGUF:Q4_K_M",
	]);
});

it("starts Ollama closed to websites", async () => {
	let isUp = false;
	vi.stubGlobal("Executor", {});
	vi.stubGlobal("fetch", async () => {
		if (!isUp) throw new TypeError("refused");
		return new Response("{}");
	});
	alpine.capture.mockResolvedValue({ output: "yes" });
	alpine.start.mockImplementation(async () => {
		isUp = true;
		return { id: "1", done: new Promise(() => {}) };
	});
	await ollama.ensureRunning();
	const [script] = alpine.start.mock.lastCall;
	expect(script).toContain("OLLAMA_HOST=127.0.0.1:11434");
	expect(script).not.toContain("OLLAMA_ORIGINS");
});
