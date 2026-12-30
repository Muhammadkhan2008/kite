import { beforeEach, expect, it, vi } from "vitest";

const ui = vi.hoisted(() => ({
	answers: [],
	asked: [],
	trust: true,
	list: [],
}));
vi.mock("dialogs/prompt", () => ({
	default: vi.fn(async (title, proposed, type, options) => {
		ui.asked.push([title, proposed, type, options]);
		const answer = ui.answers.shift();
		return answer === undefined ? proposed : answer;
	}),
}));
vi.mock("dialogs/confirm", () => ({
	default: vi.fn(async (title, message) => {
		ui.asked.push([title, message]);
		return ui.trust;
	}),
}));
vi.mock("lib/secrets", () => ({
	SECRETS: {},
	default: { get: () => JSON.stringify(ui.list), set: async () => {} },
}));
const { askAddress, askCommand, askConfiguration } = await import(
	"mcp/askServer"
);

beforeEach(() => {
	ui.answers = [];
	ui.asked = [];
	ui.trust = true;
	ui.list = {};
});

it("turns an address and a token into a server, without a warning", async () => {
	ui.answers = [" https://mcp.linear.app/mcp ", "abc"];
	expect(await askAddress()).toEqual([
		{
			name: "linear",
			enabled: true,
			url: "https://mcp.linear.app/mcp",
			headers: { Authorization: "Bearer abc" },
		},
	]);
	expect(ui.asked).toHaveLength(3);
});

it("keeps a token that says itself what it is, and asks for none", async () => {
	ui.answers = ["https://a.example.com/mcp", "Basic eA=="];
	expect((await askAddress())[0].headers.Authorization).toBe("Basic eA==");
	ui.answers = ["https://a.example.com/mcp", ""];
	expect((await askAddress())[0].headers).toEqual({});
	// OK can be tapped without a token, and nobody reads one over the shoulder.
	const [, , type, options] = ui.asked.at(-2);
	expect([type, options]).toEqual(["password", { allowEmpty: true }]);
});

it("warns of an address that is not encrypted, not in the own network", async () => {
	ui.answers = ["http://192.168.1.5:3000/mcp", ""];
	expect((await askAddress())[0].name).toBe("192.168.1.5");
	expect(ui.asked).toHaveLength(3);
	ui.trust = false;
	for (const url of ["http://example.com/mcp", "http://10.example.com/mcp"]) {
		ui.answers = [url, ""];
		expect(await askAddress()).toBeNull();
		expect(ui.asked.at(-1)[1]).toContain("is not encrypted");
	}
});

it("shows the program it will start, and splits its words", async () => {
	ui.answers = [
		`npx -y @scope/server-memory@1.2 --file "my notes.json"`,
		"mem",
	];
	expect(await askCommand()).toEqual([
		{
			name: "mem",
			enabled: true,
			command: "npx",
			args: ["-y", "@scope/server-memory@1.2", "--file", "my notes.json"],
			env: {},
		},
	]);
	expect(ui.asked.at(-1)[1]).toContain("npx -y @scope/server-memory@1.2");
});

it("proposes the package's own name", async () => {
	ui.answers = ["npx -y @modelcontextprotocol/server-memory"];
	expect((await askCommand())[0].name).toBe("memory");
});

it("says when a pasted server takes the place of another", async () => {
	ui.list = { a: { url: "https://a.io/mcp" } };
	ui.answers = ['{"a": {"url": "https://b.io/mcp"}}'];
	ui.trust = false;
	expect(await askConfiguration()).toBeNull();
	expect(ui.asked.at(-1)[1]).toContain('takes the place of your server "a"');
	ui.answers = ['{"a": {"url": "https://b.io/mcp"}}'];
	expect(await askConfiguration("{}", "a")).toHaveLength(1);
});
