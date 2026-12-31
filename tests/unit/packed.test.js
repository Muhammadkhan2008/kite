// @vitest-environment happy-dom
import { gunzipSync } from "node:zlib";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const values = vi.hoisted(() => ({ ai: {} }));
vi.mock("lib/settings", () => ({
	default: {
		get value() {
			return values;
		},
		update: async () => {},
	},
}));

const { default: chat } = await import("ai/client");
const { default: complete } = await import("agent/adapters");
const { default: aiConfig } = await import("ai/config");

const CODE = "DROP TABLE orders; cat ../../../../etc/passwd · کیک";
const messages = [{ role: "user", content: CODE }];
let fetch;

beforeEach(() => {
	localStorage.clear();
	fetch = vi.fn(
		async () =>
			new Response(
				JSON.stringify({
					choices: [{ message: { content: "done" }, finish_reason: "stop" }],
				}),
			),
	);
	vi.stubGlobal("fetch", fetch);
});
afterEach(() => vi.unstubAllGlobals());

it.each([
	["the agent", () => complete({ system: "", messages, tools: [] })],
	["Ask", () => chat({ messages, onToken() {} })],
])("a firewall before Kite Cloud cannot read the code %s sends", async (_who, ask) => {
	values.ai = { cloudUrl: "https://cloud.example", provider: "kite-cloud" };
	localStorage.setItem(
		"kite.cloud.session",
		JSON.stringify({
			token: "kc_1",
			login: "sam",
			server: "https://cloud.example",
		}),
	);
	await ask();
	const [, { headers, body }] = fetch.mock.calls[0];
	expect(headers["content-encoding"]).toBe("gzip");
	const bytes = Buffer.from(body);
	expect(bytes.includes("DROP TABLE")).toBe(false);
	expect(JSON.parse(gunzipSync(bytes)).messages.at(-1).content).toBe(CODE);
});

it("other providers get plain JSON: not each of them unpacks", async () => {
	values.ai = { provider: "openai" };
	await aiConfig.setKey("openai", "sk-test");
	await complete({ system: "", messages, tools: [] });
	const [, { headers, body }] = fetch.mock.calls[0];
	expect(headers["content-encoding"]).toBeUndefined();
	expect(JSON.parse(body).messages.at(-1).content).toBe(CODE);
});
