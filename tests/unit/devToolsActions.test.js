import { beforeEach, expect, it, vi } from "vitest";

const answers = vi.hoisted(() => ({ prompt: [], confirm: true, asked: [] }));
vi.mock("dialogs/prompt", () => ({
	default: async (message, value, type, options) => {
		answers.asked.push({ message, ...options });
		return answers.prompt.shift();
	},
}));
vi.mock("dialogs/confirm", () => ({ default: async () => answers.confirm }));
vi.mock("dialogs/select", () => ({ default: vi.fn() }));
vi.mock("components/toast", () => ({ default: vi.fn() }));
vi.mock("builtins/terminalRunner", () => ({ projectPathInTerminal: vi.fn() }));

const saved = vi.hoisted(() => ({}));
vi.mock("../../src/devTools/vault", () => ({
	TOKEN_KINDS: ["github", "npm"].map((id) => ({ id, name: id })),
	default: {
		hasToken: (kind) => !!saved[kind],
		tokenUser: () => "",
		setToken: (kind, token) => (saved[kind] = token),
		writeTokenFile: async (kind) => `/private/${kind}`,
	},
}));

const { default: createActions } = await import("../../src/devTools/actions");
const run = vi.fn();
const { changeToken } = createActions(run);

beforeEach(() => {
	run.mockClear();
	answers.asked.length = 0;
});

it("hands a new npm token to npm", async () => {
	answers.prompt = ["npm_1"];
	await changeToken("npm");
	expect(saved.npm).toBe("npm_1");
	expect(run.mock.calls[0][0]).toContain("/private/npm");
	expect(run.mock.calls[0][0]).not.toContain("npm_1");
});

it("removes a token with an empty answer and signs out when asked to", async () => {
	saved.github = "ghp_1";
	answers.prompt = [""];
	await changeToken("github");
	expect(answers.asked[0].allowEmpty).toBe(true);
	expect(saved.github).toBe("");
	expect(run.mock.calls[0][0]).toContain("gh auth logout");

	answers.prompt = [""];
	answers.confirm = false;
	run.mockClear();
	await changeToken("github");
	expect(answers.asked[1].allowEmpty).toBe(false);
	expect(run).not.toHaveBeenCalled();
});
