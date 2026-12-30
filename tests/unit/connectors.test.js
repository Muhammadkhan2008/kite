import { createServer } from "node:http";
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";

const store = vi.hoisted(() => ({ values: {} }));
vi.mock("lib/secrets", () => ({
	SECRETS: { connectors: "c", outsideServers: "s" },
	default: {
		get: (key) => store.values[key] ?? null,
		async set(key, value) {
			store.values[key] = value;
		},
	},
}));
const lookAt = vi.hoisted(() => vi.fn(async () => []));
vi.mock("mcp/index", () => ({ lookAt }));

const { default: catalogue } = await import("connectors/catalogue");
const { default: connectors } = await import("connectors/index");
const { default: logoOf } = await import("connectors/logo");

const TOKEN = "secret-token-123";
const seen = [];
let base;
const server = createServer((request, response) => {
	let body = "";
	request.on("data", (part) => {
		body += part;
	});
	request.on("end", () => {
		seen.push({
			method: request.method,
			url: request.url,
			headers: request.headers,
			body,
		});
		const isRight = request.headers["x-api-key"] === `Key ${TOKEN}`;
		if (request.url === "/v1/away") {
			response.writeHead(302, { location: "http://localhost:1/steal" }).end();
			return;
		}
		response.writeHead(isRight ? 200 : 401, {
			"content-type": "application/json",
		});
		response.end(
			JSON.stringify({ echo: request.headers["x-api-key"], url: request.url }),
		);
	});
});
beforeAll(async () => {
	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
	base = `http://127.0.0.1:${server.address().port}/v1`;
});
afterAll(() => server.close());
beforeEach(() => {
	store.values = {};
	seen.length = 0;
	vi.clearAllMocks();
});
const custom = () => catalogue.find(({ id }) => id === "custom");
const connectCustom = () =>
	connectors.connect(custom(), {
		title: "My shop",
		base: `${base}/`,
		header: "X-Api-Key: Key",
		token: ` ${TOKEN} `,
	});

describe("the list of services", () => {
	it("names where each token comes from and how it is checked", () => {
		expect(catalogue.length).toBeGreaterThan(30);
		expect(new Set(catalogue.map(({ id }) => id)).size).toBe(catalogue.length);
		for (const it of catalogue.filter(({ id }) => id !== "custom")) {
			expect(it.tokenUrl, it.id).toMatch(/^https:\/\//);
			expect(it.tokenHelp.length, it.id).toBeGreaterThan(5);
			const address = it.mcp || it.base;
			if (address) expect(address, it.id).toMatch(/^https:\/\//);
			else expect(it.fields.map(({ key }) => key)).toContain("base");
			if (it.mcp) continue;
			expect(it.test, it.id).toMatch(/^\//);
			expect(it.docs.length, it.id).toBeGreaterThan(20);
			const values = { token: TOKEN, email: "e", user: "u", key: "k" };
			for (const value of Object.values(it.headers?.(values) || {})) {
				expect(value, it.id).not.toMatch(/undefined|[\r\n]/);
			}
		}
	});
});

it("every service has its logo", () => {
	for (const { id } of catalogue) {
		const svg = decodeURIComponent(logoOf(id));
		expect(svg, id).toMatch(
			/^data:image\/svg\+xml,<svg .+<(path|text) .+<\/svg>$/,
		);
	}
	expect(logoOf("huggingface")).toContain(encodeURIComponent("#1b1b1b"));
	expect(logoOf("vercel")).toContain(encodeURIComponent('fill="#fff"'));
});

it("Slack's refusal is told in plain words", async () => {
	const fetch = vi
		.spyOn(globalThis, "fetch")
		.mockResolvedValue(new Response('{"ok":false,"error":"invalid_auth"}'));
	const slack = catalogue.find(({ id }) => id === "slack");
	await expect(connectors.connect(slack, { token: "x" })).rejects.toThrow(
		"Slack does not accept this login (invalid_auth)",
	);
	fetch.mockRestore();
});

it("Telegram and Resend refuse a login with a status of their own", async () => {
	for (const [id, status] of [
		["telegram", 404],
		["resend", 400],
	]) {
		const fetch = vi
			.spyOn(globalThis, "fetch")
			.mockResolvedValue(new Response("{}", { status }));
		const service = catalogue.find((it) => it.id === id);
		await expect(connectors.connect(service, { token: "x" })).rejects.toThrow(
			`${service.name} does not accept this login (${status})`,
		);
		fetch.mockRestore();
	}
});

it("Linear gets a content type, also with a GET", async () => {
	const fetch = vi
		.spyOn(globalThis, "fetch")
		.mockResolvedValue(new Response("{}", { status: 200 }));
	const linear = catalogue.find(({ id }) => id === "linear");
	await connectors.connect(linear, { token: "lin_api_1" });
	const sent = new Headers(fetch.mock.calls[0][1].headers);
	expect(sent.get("content-type")).toBe("application/json");
	expect(sent.get("authorization")).toBe("lin_api_1");
	fetch.mockRestore();
	await connectors.disconnect("linear");
});

describe("a connected API", () => {
	it("is one tool that adds the login and never shows it", async () => {
		await connectCustom();
		const [tool] = connectors.tools();
		expect(tool).toMatchObject({
			name: "connect_custom_my_shop",
			risk: "outside",
			place: new URL(base).host,
		});
		expect(JSON.stringify(tool)).not.toContain(TOKEN);
		const answer = await tool.run(
			{ method: "POST", path: "/orders?x=1", body: { a: 1 } },
			{},
		);
		expect(seen[0]).toMatchObject({
			method: "POST",
			url: "/v1/orders?x=1",
			body: '{"a":1}',
		});
		expect(seen[0].headers["x-api-key"]).toBe(`Key ${TOKEN}`);
		expect(answer).toContain("200\n");
		expect(answer).toContain("•••");
		expect(answer).not.toContain(TOKEN);
	});

	it.each([
		"https://evil.example/x",
		"//evil.example/x",
		"/../admin",
		"/%2e%2e/admin",
		"http:evil",
		"/a/../../admin",
	])("keeps the login away from %s", async (path) => {
		await connectCustom();
		const [tool] = connectors.tools();
		const outside = await tool.run({ path }, {}).then(
			() => seen.map(({ url }) => url),
			() => "refused",
		);
		if (outside !== "refused") {
			for (const url of outside) expect(url).toMatch(/^\/v1\//);
		}
	});

	it("checks a login before it is kept", async () => {
		const telegram = catalogue.find(({ id }) => id === "telegram");
		const fetch = vi.spyOn(globalThis, "fetch");
		fetch.mockResolvedValueOnce(
			new Response('{"ok":false,"error_code":401}', { status: 401 }),
		);
		await expect(
			connectors.connect(telegram, { token: "12:bad" }),
		).rejects.toThrow(/does not accept this login/);
		expect(connectors.list()).toEqual([]);
		fetch.mockResolvedValueOnce(new Response('{"ok":true}'));
		await connectors.connect(telegram, { token: "12:good" });
		expect(fetch.mock.lastCall[0]).toBe(
			"https://api.telegram.org/bot12:good/getMe",
		);
		expect(JSON.stringify(connectors.tools())).not.toContain("12:good");
		fetch.mockRejectedValueOnce(new Error("no route to bot12:good"));
		await expect(
			connectors.tools()[0].run({ path: "/getMe" }, {}),
		).rejects.toThrow("no route to bot•••");
		fetch.mockRestore();
		await connectors.disconnect("telegram");
		expect(connectors.list()).toEqual([]);
		expect(store.values.c).toBe(null);
	});
});

it("a wrong key is told, also when the MCP server lists its tools for everybody", async () => {
	const context7 = catalogue.find(({ id }) => id === "context7");
	const fetch = vi
		.spyOn(globalThis, "fetch")
		.mockResolvedValue(new Response("no", { status: 401 }));
	await expect(connectors.connect(context7, { token: "x" })).rejects.toThrow(
		/does not accept this login/,
	);
	expect(connectors.list()).toEqual([]);
	fetch.mockRestore();
});

it("a service with its own MCP server becomes one of the outside servers", async () => {
	const github = catalogue.find(({ id }) => id === "github");
	lookAt.mockRejectedValueOnce(new Error("no network"));
	await expect(connectors.connect(github, { token: "x" })).rejects.toThrow(
		"no network",
	);
	lookAt.mockRejectedValueOnce(
		Object.assign(new Error('add it to the server\'s "headers"'), {
			status: 401,
		}),
	);
	await expect(connectors.connect(github, { token: "x" })).rejects.toThrow(
		"GitHub does not accept this login (401)",
	);
	lookAt.mockRejectedValueOnce(
		Object.assign(new Error("400: Authorization header is badly formatted"), {
			status: 400,
		}),
	);
	await expect(connectors.connect(github, { token: "x" })).rejects.toThrow(
		"GitHub does not accept this login (400)",
	);
	expect(store.values.s).toBeUndefined();
	await connectors.connect(github, { token: "ghp_1" });
	expect(JSON.parse(store.values.s)).toEqual({
		GitHub: {
			enabled: true,
			url: "https://api.githubcopilot.com/mcp/",
			headers: { Authorization: "Bearer ghp_1" },
		},
	});
	expect(connectors.tools()).toEqual([]);
	await connectors.disconnect("github");
	expect(store.values.s).toBe(null);
});
