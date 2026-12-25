// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from "vitest";

const phone = vi.hoisted(() => ({ said: [], hear: null }));
vi.mock("native/agentWork", () => {
	const call =
		(name) =>
		async (...values) => {
			phone.said.push([name, ...values].slice(0, 3).join(" "));
		};
	return {
		default: {
			listen: (heard) => {
				phone.hear = heard;
			},
			start: call("start"),
			say: call("say"),
			stop: call("stop"),
			ask: call("ask"),
			tell: call("tell"),
			withdraw: call("withdraw"),
		},
	};
});

const { default: agentNotices } = await import("ai/agentNotices");
const { default: agentStatus } = await import("ai/agentStatus");
const openChat = vi.fn();
agentNotices(openChat);

beforeEach(() => {
	show(true);
	agentStatus.end("idle");
	phone.said.length = 0;
});

it("takes the question back when the task is stopped from outside", () => {
	show(false);
	agentStatus.begin(() => agentStatus.end("idle"));
	agentStatus.ask("Run pkill -f node", ["deny"], vi.fn());
	expect(phone.said.at(-1)).toContain("The agent needs your OK");
	phone.hear({ choice: "stop" });
	expect(phone.said.at(-1)).toBe("withdraw");
});

it("keeps the result until the user is back in Kite", () => {
	show(false);
	agentStatus.begin(vi.fn());
	agentStatus.end("done", "Three files changed");
	expect(phone.said.at(-1)).toBe("tell The agent is done Three files changed");
	show(true);
	expect(phone.said.at(-1)).toBe("withdraw");
});

it("asks nothing outside while Kite is on screen", () => {
	agentStatus.begin(vi.fn());
	agentStatus.ask("Run ls", ["allow", "deny"], vi.fn());
	expect(phone.said.some((it) => it.startsWith("ask"))).toBe(false);
});

it("passes on only an answer that belongs to the question", () => {
	const decide = vi.fn();
	show(false);
	agentStatus.begin(vi.fn());
	agentStatus.ask("Run rm -r x", ["deny"], decide);
	const { question } = agentStatus.current;
	phone.hear({ choice: "allow", question });
	phone.hear({ choice: "deny", question: "an older one" });
	expect(decide).not.toHaveBeenCalled();
	phone.hear({ choice: "deny", question });
	expect(decide).toHaveBeenCalledWith("deny");
	phone.hear({ choice: "open" });
	expect(openChat).toHaveBeenCalled();
});

function show(isShown) {
	Object.defineProperty(document, "hidden", {
		configurable: true,
		value: !isShown,
	});
	document.dispatchEvent(new Event("visibilitychange"));
}
