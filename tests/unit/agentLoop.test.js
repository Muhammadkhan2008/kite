import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
	replies: [],
	permissionMode: "edits",
	ran: [],
}));

vi.mock("ai/config", () => ({
	default: {
		get value() {
			return { permissionMode: state.permissionMode, agentInstructions: "" };
		},
	},
}));
vi.mock("agent/adapters", () => ({
	default: vi.fn(async () => state.replies.shift()),
}));
vi.mock("agent/workspace", () => ({
	getWorkspace: async () => ({
		url: "file:///w",
		name: "w",
		terminalPath: "/w",
	}),
}));
vi.mock("agent/tools", () => {
	const make = (name, risk) => ({
		name,
		risk,
		description: name,
		parameters: { type: "object", properties: {} },
		title: () => name,
		run: async () => {
			state.ran.push(name);
			return `${name} done`;
		},
	});
	const tools = [
		make("read_file", "read"),
		make("write_file", "edit"),
		make("run_command", "command"),
	];
	return {
		default: tools,
		getTool: (name) => tools.find((tool) => tool.name === name),
	};
});

const { default: Agent } = await import("agent/agent");

function events(decision = "allow") {
	return {
		texts: [],
		approvals: [],
		onText(text) {
			this.texts.push(text);
		},
		onToolStart() {},
		onToolEnd() {},
		async onApproval(call) {
			this.approvals.push(call.name);
			return decision;
		},
	};
}

const call = (id, name) => ({ id, name, args: {} });

describe("agent loop", () => {
	beforeEach(() => {
		state.ran = [];
		state.permissionMode = "edits";
	});

	it("runs tools until the model answers, asking only for commands in edits mode", async () => {
		state.replies = [
			{
				text: "",
				toolCalls: [
					call("1", "read_file"),
					call("2", "write_file"),
					call("3", "run_command"),
				],
			},
			{ text: "Done", toolCalls: [] },
		];
		const agent = new Agent();
		const ev = events();
		await agent.run("task", ev);
		expect(state.ran).toEqual(["read_file", "write_file", "run_command"]);
		expect(ev.approvals).toEqual(["run_command"]);
		expect(ev.texts).toEqual(["Done"]);
		const toolMessage = agent.messages.find(
			(message) => message.role === "tool",
		);
		expect(toolMessage.results.map((result) => result.content)).toEqual([
			"read_file done",
			"write_file done",
			"run_command done",
		]);
	});

	it("reports a denied action to the model without running it", async () => {
		state.permissionMode = "ask";
		state.replies = [
			{ text: "", toolCalls: [call("1", "write_file")] },
			{ text: "ok", toolCalls: [] },
		];
		const agent = new Agent();
		await agent.run("task", events("deny"));
		expect(state.ran).toEqual([]);
		const result = agent.messages.find((message) => message.role === "tool")
			.results[0];
		expect(result).toMatchObject({
			isError: true,
			content: "The user declined this action.",
		});
	});

	it("remembers 'always' for the session and skips approval in auto mode", async () => {
		state.permissionMode = "ask";
		state.replies = [
			{ text: "", toolCalls: [call("1", "run_command")] },
			{ text: "", toolCalls: [call("2", "run_command")] },
			{ text: "fin", toolCalls: [] },
		];
		const agent = new Agent();
		const ev = events("always");
		await agent.run("task", ev);
		expect(ev.approvals).toEqual(["run_command"]);
		expect(state.ran).toEqual(["run_command", "run_command"]);

		state.permissionMode = "auto";
		state.replies = [
			{ text: "", toolCalls: [call("3", "write_file")] },
			{ text: "x", toolCalls: [] },
		];
		const fresh = new Agent();
		const autoEvents = events("deny");
		await fresh.run("task", autoEvents);
		expect(autoEvents.approvals).toEqual([]);
	});
});
