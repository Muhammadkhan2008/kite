import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ replies: [], sent: [], grants: [] }));
vi.mock("ai/config", () => ({
	default: {
		value: { permissionMode: "edits" },
		modeChanges: 0,
		activeProvider: () => ({}),
	},
}));
vi.mock("lib/alpine", () => ({
	quote: (value) => `'${String(value).replaceAll("'", `'"'"'`)}'`,
}));
vi.mock("lib/platform", () => ({ default: {} }));
vi.mock("agent/withoutSecrets", () => ({ default: vi.fn() }));
vi.mock("connectors/index", () => ({ default: { tools: () => [] } }));
vi.mock("agent/skills/index", () => ({
	default: async () => [],
	skillNames: () => "",
}));
vi.mock("mcp/index", () => ({ default: async () => [] }));
vi.mock("agent/commands", () => ({ withCommand: async (text) => text }));
vi.mock("agent/projectRules", () => ({
	default: async () => ({ files: [], text: "" }),
}));
vi.mock("agent/context", async (original) => ({
	...(await original()),
	projectSnapshot: async () => "",
}));
vi.mock("agent/adapters", () => ({
	default: vi.fn(async (request) => {
		state.sent.push(structuredClone(request));
		return state.replies.shift();
	}),
}));
vi.mock("agent/workspace", () => ({
	getWorkspace: async () => ({
		url: "file:///shop",
		name: "shop",
		terminalPath: "/shop",
	}),
	setProject: vi.fn(),
}));
vi.mock("vm/remote", () => ({
	capture: vi.fn(),
	start: vi.fn(),
	NO_FOLDER: 97,
}));
vi.mock("agent/tools", async () => {
	const { default: screenTools } = await import("agent/screenTools");
	const { default: commandTool } = await import("agent/commandTool");
	const { default: findTool } = await import("agent/findTools");
	const tools = [commandTool, ...screenTools, findTool];
	return {
		default: tools,
		getTool: (name) => tools.find((tool) => tool.name === name),
	};
});

const { default: Agent } = await import("agent/agent");
const { default: vms } = await import("vm/vms");
const { goTo } = await import("agent/agentWorkspace");
const { setProject } = await import("agent/workspace");
const { capture, start } = await import("vm/remote");
const { choosePictures, hasPictures } = await import("ai/formats/pictures");

const VM = {
	id: "profile-1",
	name: "AWS",
	address: "ubuntu@1.2.3.4",
	folder: "/home/ubuntu/kite",
};
const events = () => ({
	approvals: [],
	ended: [],
	onText() {},
	onToolStart() {},
	onToolEnd(call, result) {
		this.ended.push(result);
	},
	async onApproval(call) {
		this.approvals.push(call.name);
		return "always";
	},
});
const call = (name, args = {}) => ({ id: name, name, args });
const screen = (picture) => ({
	code: 0,
	output: `\nWINDOW Firefox\nPICTURE\n${picture}`,
});

beforeEach(() => {
	localStorage.clear();
	state.sent = [];
	vms.save(VM);
	vms.use(VM.id);
	vi.clearAllMocks();
});

describe("the agent on a VM", () => {
	it("is told where it is, and runs commands there", async () => {
		start.mockImplementation(async (vm, command, { onOutput }) => {
			onOutput("Linux\n");
			return { done: Promise.resolve(0), stop: async () => true };
		});
		state.replies = [
			{ text: "", toolCalls: [call("run_command", { command: "uname" })] },
			{ text: "Done", toolCalls: [] },
		];
		const ev = events();
		await new Agent().run("task", ev);
		expect(start.mock.calls[0].slice(0, 2)).toEqual([VM, "uname"]);
		expect(ev.ended[0].content).toBe(
			"exit code: 0 (in /home/ubuntu/kite on AWS)\nLinux",
		);
		const { system, tools } = state.sent[0];
		expect(system).toContain('cloud VM "AWS" (ubuntu@1.2.3.4)');
		expect(system).not.toContain("Alpine");
		expect(
			tools.find(({ name }) => name === "run_command").description,
		).toContain('on the user\'s VM "AWS"');
		expect(tools.map(({ name }) => name)).toContain("vm_click");
	});

	it("offers no VM tools on the phone", async () => {
		vms.use(null);
		state.replies = [{ text: "Done", toolCalls: [] }];
		await new Agent().run("task", events());
		const names = state.sent[0].tools.map(({ name }) => name);
		expect(names).toEqual(["run_command", "find_tools"]);
		expect(state.sent[0].system).toContain("Alpine");
	});

	it("starts a new conversation when the place changes", async () => {
		const agent = new Agent();
		state.replies = [
			{ text: "One", toolCalls: [] },
			{ text: "Two", toolCalls: [] },
		];
		await agent.run("on the VM", events());
		vms.use(null);
		const onProjectChange = vi.fn();
		await agent.run("on the phone", { ...events(), onProjectChange });
		expect(onProjectChange).toHaveBeenCalled();
		expect(agent.messages).toHaveLength(2);
	});

	it("sends only the newest picture, and one Always is for the screen", async () => {
		capture
			.mockResolvedValueOnce(screen("AAAA"))
			.mockResolvedValue(screen("BBBB"));
		state.replies = [
			{ text: "", toolCalls: [call("vm_click", { x: 5000, y: 3 })] },
			{ text: "", toolCalls: [call("vm_type", { text: "it's $(rm)" })] },
			{ text: "Done", toolCalls: [] },
		];
		const ev = events();
		const agent = new Agent();
		await agent.run("task", ev);
		expect(ev.approvals).toEqual(["vm_click"]);
		expect(capture.mock.calls[0][1]).toContain("mousemove --sync 1279 3 click");
		expect(capture.mock.calls[1][1]).toContain(`-- 'it'"'"'s $(rm)'`);
		const images = state.sent
			.at(-1)
			.messages.flatMap(({ results = [] }) => results)
			.map((result) => result.images);
		expect(images).toEqual([[], ["data:image/jpeg;base64,BBBB"]]);
		expect(ev.ended[1].content).toContain("Window in front: Firefox");
	});

	it("says what to do when the screen is off", async () => {
		capture.mockResolvedValue({ code: 3, output: "OFF" });
		state.replies = [
			{ text: "", toolCalls: [call("vm_screen")] },
			{ text: "Done", toolCalls: [] },
		];
		const ev = events();
		await new Agent().run("task", ev);
		expect(ev.approvals).toEqual([]);
		expect(ev.ended[0]).toMatchObject({ isError: true });
		expect(ev.ended[0].content).toContain("vm_start_screen");
	});
});

describe("tools of the catalogue", () => {
	const answer = (output, code = 0) =>
		start.mockImplementation(async (_vm, _command, { onOutput }) => {
			onOutput(output);
			return { done: Promise.resolve(code), stop: async () => true };
		});

	it("become the model's after it looked for them", async () => {
		answer("tea");
		state.replies = [
			{
				text: "",
				toolCalls: [call("find_tools", { query: "docker containers list" })],
			},
			{ text: "", toolCalls: [call("docker_list", { all: "true" })] },
			{ text: "Done", toolCalls: [] },
		];
		const ev = { ...events(), onApproval: vi.fn(async () => "allow") };
		await new Agent().run("task", ev);
		const names = state.sent.map(({ tools }) => tools.map(({ name }) => name));
		expect(names[0]).not.toContain("docker_list");
		expect(names[1]).toContain("docker_list");
		expect(JSON.stringify(state.sent[1].tools)).not.toContain("commandOf");
		const [asked] = ev.onApproval.mock.calls[0];
		expect(asked.command).toMatch(/ ps '?-a'? --format /);
		expect(start.mock.calls[0][1]).toContain(asked.command);
		expect(ev.ended[1].content).toContain("tea");
	});

	it("work by name, and one that loses work asks in every mode", async () => {
		const { default: aiConfig } = await import("ai/config");
		aiConfig.value.permissionMode = "auto";
		answer("ok");
		state.replies = [
			{ text: "", toolCalls: [call("git_log")] },
			{ text: "", toolCalls: [call("git_reset_hard")] },
			{ text: "", toolCalls: [call("git_switch", { branch: "-x" })] },
			{ text: "", toolCalls: [call("no_such_tool")] },
			{ text: "Done", toolCalls: [] },
		];
		const ev = events();
		await new Agent().run("task", ev);
		aiConfig.value.permissionMode = "edits";
		expect(ev.approvals).toEqual(["git_reset_hard"]);
		expect(ev.ended[2].content).toMatch(/^Not run: branch must be one word/);
		const last = state.sent.at(-1).messages.at(-1).results[0];
		expect(last.content).toBe("Unknown tool: no_such_tool");
	});
});

describe("pictures of tools", () => {
	const messages = [
		{ role: "user", content: "go", images: ["data:u"] },
		{
			role: "tool",
			results: [{ id: "1", name: "vm_click", content: "a", images: [] }],
		},
		{
			role: "tool",
			results: [
				{ id: "2", name: "vm_screen", content: "b", images: ["data:s"] },
				{ id: "3", name: "run_command", content: "c" },
			],
		},
	];

	it("follow their result as a message of the user", () => {
		const sent = choosePictures(messages);
		expect(sent.map(({ role }) => role)).toEqual([
			"user",
			"tool",
			"tool",
			"user",
		]);
		expect(sent[0].images).toEqual(["data:u"]);
		expect(sent[1].results[0].content).toContain("not sent again");
		expect(sent[2].results[0]).toEqual({
			id: "2",
			name: "vm_screen",
			content: "b",
		});
		expect(sent[3].images).toEqual(["data:s"]);
		expect(hasPictures(messages.slice(1))).toBe(true);
	});

	it("are not sent to a blind model, which is told so", () => {
		const sent = choosePictures(messages, { noPictures: true });
		expect(JSON.stringify(sent)).not.toContain("data:");
		expect(sent[2].results[0].content).toContain("cannot see pictures");
	});
});

describe("places", () => {
	it("go back to a VM, or to a project on the phone", () => {
		vms.use(null);
		goTo("sftp://profile-1/home/ubuntu/other");
		expect(vms.active().folder).toBe("/home/ubuntu/other");
		goTo("file:///shop");
		expect(vms.active()).toBe(null);
		expect(setProject).toHaveBeenCalledWith("file:///shop");
	});

	it("are this phone again when the VM is removed", () => {
		const listener = vi.fn();
		vms.onChange(listener);
		vms.remove(VM.id);
		expect(vms.active()).toBe(null);
		expect(vms.list()).toEqual([]);
		expect(listener).toHaveBeenCalledTimes(1);
	});
});
