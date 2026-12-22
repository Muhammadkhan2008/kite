import { describe, expect, it } from "vitest";
import providerPool from "../src/providerPool.js";

const said = (message, finish_reason = "stop") =>
	Response.json({ id: "1", choices: [{ message, finish_reason }] });
const refuse = (message, status = 400) => Response.json({ error: { message } }, { status });

/** A pool with one provider that answers with `answer(body)`. */
function pool(answer) {
	const asked = [];
	const provider = {
		id: "p1",
		name: "P",
		baseUrl: "https://p.example/v1",
		key: "dummy",
		models: [{ id: "m", upstream: "up" }],
		rpm: 0,
		concurrency: 0,
		dailyTokens: 0,
		priority: 1,
		enabled: true,
	};
	const box = providerPool({
		store: { listProviders: async () => [provider] },
		box: {},
		env: {},
		now: () => 1000,
		fetch: async (url, init) => {
			asked.push(JSON.parse(init.body));
			return answer(asked.at(-1));
		},
	});
	const body = {
		messages: [
			{ role: "system", content: "Sys" },
			{ role: "user", content: "Hi" },
		],
		max_tokens: 4096,
		temperature: 0.2,
		stream: false,
	};
	return { asked, ask: () => box.complete(body, "m", 0) };
}

describe("providers that want requests their own way", () => {
	it("learns token, temperature and system rules once and keeps them", async () => {
		const { asked, ask } = pool((body) => {
			if ("max_tokens" in body) {
				return refuse("Unsupported parameter: 'max_tokens'. Use 'max_completion_tokens' instead.");
			}
			if ("temperature" in body) return refuse("temperature is deprecated for this model");
			if (body.messages[0].role === "system") return refuse("system role is not supported");
			return said({ content: "ok" });
		});
		expect((await ask()).data.choices[0].message.content).toBe("ok");
		expect(asked).toHaveLength(4);
		expect(asked[3]).toEqual({
			model: "up",
			max_completion_tokens: 4096,
			messages: [{ role: "user", content: "Sys\n\nHi" }],
			stream: false,
		});
		await ask();
		expect(asked).toHaveLength(5);
	});

	it("puts a stream together for a provider that only streams", async () => {
		const chunk = (delta, finish_reason = null) =>
			`data: ${JSON.stringify({ id: "1", choices: [{ delta, finish_reason }] })}\n\n`;
		const { ask } = pool((body) => {
			if (!body.stream) return refuse("Stream must be set to true");
			const call = (id, name, args) => ({
				tool_calls: [{ index: 0, id, function: { name, arguments: args } }],
			});
			return new Response(
				chunk({ content: "Look" }) +
					chunk(call("a", "read_file", '{"path":')) +
					chunk(call(undefined, undefined, '"x"}')) +
					chunk({}, "tool_calls") +
					"data: [DONE]\n\n",
			);
		});
		const [choice] = (await ask()).data.choices;
		expect(choice.finish_reason).toBe("tool_calls");
		expect(choice.message.content).toBe("Look");
		expect(choice.message.tool_calls).toEqual([
			{ id: "a", type: "function", function: { name: "read_file", arguments: '{"path":"x"}' } },
		]);
	});

	it("passes on a refusal it cannot answer, after one request", async () => {
		const { asked, ask } = pool(() => refuse("The prompt is too long"));
		expect((await ask()).error).toEqual({ status: 400, message: "The prompt is too long" });
		expect(asked).toHaveLength(1);
	});
});
