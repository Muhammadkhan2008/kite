// @vitest-environment happy-dom
import { execFileSync } from "node:child_process";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("fileSystem", () => ({ default: vi.fn() }));
vi.mock("ai/config", () => ({
	default: {
		getKey: vi.fn(),
		hasKey: vi.fn(),
		activeProvider: vi.fn(() => ({ id: "openai" })),
		baseUrlOf: ({ id, baseUrl }) =>
			id === "custom" ? "https://relay.example/v1" : baseUrl,
		value: {
			models: {
				openrouter: "anthropic/claude-sonnet-4",
				custom: "relay-model",
			},
		},
	},
}));

import clis from "agentCli/clis";
import runner, { envLines } from "agentCli/runner";
import aiConfig from "ai/config";
import ollama, { isLocal, OFFLINE_MODELS } from "ai/ollama";

const byId = Object.fromEntries(clis.map((cli) => [cli.id, cli]));
const keys = (map) => {
	aiConfig.hasKey.mockImplementation((id) => !!map[id]);
	aiConfig.getKey.mockImplementation((id) => map[id] || "");
};

/** The arguments the CLI really gets from the shell. */
const argsOf = (cli) => {
	const script = [
		`${cli.bin}() { for arg in "$@"; do printf '%s\\n' "$arg"; done; }`,
		envLines(cli),
		cli.command("it's fine", false),
	].join("\n");
	return execFileSync("sh", ["-c", script], { encoding: "utf8" })
		.trim()
		.split("\n");
};

afterEach(() => {
	localStorage.clear();
	aiConfig.hasKey.mockReset();
	aiConfig.getKey.mockReset();
	vi.unstubAllGlobals();
});

describe("agent CLI keys", () => {
	it("sends Claude Code to OpenRouter when only that key exists", () => {
		keys({ openrouter: "sk-or-1" });
		const env = envLines(byId.claude);
		expect(env).toContain("ANTHROPIC_BASE_URL='https://openrouter.ai/api'");
		expect(env).toContain("ANTHROPIC_AUTH_TOKEN='sk-or-1'");
		expect(env).toContain("ANTHROPIC_MODEL='anthropic/claude-sonnet-4'");
	});

	it("prefers the Anthropic key for Claude Code", () => {
		keys({ openrouter: "sk-or-1", anthropic: "sk-ant" });
		expect(envLines(byId.claude)).toBe("export ANTHROPIC_API_KEY='sk-ant'\n");
	});

	it("points Qwen Code at an OpenAI-compatible endpoint", () => {
		keys({ openrouter: "sk-or-1" });
		const env = envLines(byId.qwen);
		expect(env).toContain("OPENAI_BASE_URL='https://openrouter.ai/api/v1'");
		expect(env).toContain("OPENAI_API_KEY='sk-or-1'");
	});

	it("uses a custom provider in Claude Code, Codex and Qwen Code", () => {
		keys({ custom: "dummy-key" });
		const claude = envLines(byId.claude);
		expect(claude).toContain("ANTHROPIC_BASE_URL='https://relay.example'");
		expect(claude).toContain("ANTHROPIC_AUTH_TOKEN='dummy-key'");
		expect(claude).toContain("ANTHROPIC_MODEL='relay-model'");
		expect(envLines(byId.qwen)).toContain(
			"OPENAI_BASE_URL='https://relay.example/v1'",
		);
		expect(argsOf(byId.codex)).toEqual([
			"-c",
			"model_provider=kite",
			"-c",
			"model_providers.kite.name=Custom",
			"-c",
			"model_providers.kite.base_url=https://relay.example/v1",
			"-c",
			"model_providers.kite.env_key=OPENAI_API_KEY",
			"-c",
			"model_providers.kite.wire_api=responses",
			"-m",
			"relay-model",
			"exec",
			"--skip-git-repo-check",
			"--sandbox",
			"workspace-write",
			"it's fine",
		]);
	});

	it("starts Codex plainly with an OpenAI key, without the removed --full-auto", () => {
		keys({ openai: "dummy-key" });
		expect(argsOf(byId.codex)).toEqual([
			"exec",
			"--skip-git-repo-check",
			"--sandbox",
			"workspace-write",
			"it's fine",
		]);
	});

	it("needs a GitHub token for Copilot", () => {
		keys({});
		expect(runner.missingKey(byId.copilot)).toBe("token:github");
		localStorage.setItem(
			"kite.devTools.tokens",
			JSON.stringify({ github: { token: "ghp_x" } }),
		);
		expect(runner.missingKey(byId.copilot)).toBeNull();
		expect(envLines(byId.copilot)).toContain("GH_TOKEN='ghp_x'");
	});

	it("every CLI has an interactive command and a homepage", () => {
		for (const cli of clis) {
			expect(cli.interactive).toBeTruthy();
			expect(cli.homepage).toMatch(/^https:\/\//);
		}
	});
});

describe("offline AI", () => {
	it("knows which endpoints are on this phone", () => {
		expect(isLocal("http://127.0.0.1:11434/v1")).toBe(true);
		expect(isLocal("http://localhost:11434")).toBe(true);
		expect(isLocal("http://192.168.1.5:11434/v1")).toBe(false);
	});

	it("lists phone-sized models", () => {
		expect(OFFLINE_MODELS.length).toBeGreaterThanOrEqual(5);
		expect(OFFLINE_MODELS.some((model) => model.tools)).toBe(true);
	});

	it("reports download progress from the pull stream", async () => {
		const lines = [
			{ status: "pulling manifest" },
			{ status: "downloading", total: 100, completed: 50 },
			{ status: "success" },
		]
			.map((line) => JSON.stringify(line))
			.join("\n");
		const body = new Response(lines).body;
		vi.stubGlobal(
			"fetch",
			vi.fn(async (url) =>
				url.endsWith("/api/version")
					? new Response("{}")
					: new Response(body, { status: 200 }),
			),
		);
		const seen = [];
		await ollama.pull("x:1b", (progress, status) =>
			seen.push([progress, status]),
		);
		expect(seen).toEqual([
			[null, "pulling manifest"],
			[0.5, "downloading"],
			[null, "success"],
		]);
	});

	it("turns a pull error into an exception", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async (url) =>
				url.endsWith("/api/version")
					? new Response("{}")
					: new Response('{"error":"model not found"}'),
			),
		);
		await expect(ollama.pull("nope", () => {})).rejects.toThrow(
			"model not found",
		);
	});
});
