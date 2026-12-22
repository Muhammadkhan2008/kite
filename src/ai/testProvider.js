import complete, { silent } from "agent/adapters";
import { testConnection } from "./client";
import aiConfig from "./config";
import { loadQuirks } from "./quirks";

const PING = {
	name: "ping",
	description: "Answers the user. Call it with the word they gave you.",
	parameters: {
		type: "object",
		properties: { word: { type: "string", description: "The word" } },
		required: ["word"],
	},
};

/** A busy provider can hold a request for many minutes. */
const LIMIT = 60_000;

/**
 * Checks what the user needs: that the model answers, and that the agent can
 * work with it, which takes tool calls.
 * @returns {Promise<{reply: string, agent: "tools"|"text"|"none", problem: string}>}
 */
export default async function testProvider() {
	const reply = (await limited(testConnection)).trim();
	let agent = "none";
	let problem = "";
	try {
		const { toolCalls } = await limited((signal) =>
			complete({
				system: "You are testing a connection. Use the tool you are given.",
				messages: [
					{ role: "user", content: 'Call the ping tool with the word "pong".' },
				],
				tools: [PING],
				signal,
			}),
		);
		if (toolCalls.some((call) => call.name === PING.name)) {
			const { textTools } = loadQuirks(
				aiConfig.activeBaseUrl(),
				aiConfig.activeModel(),
			);
			agent = textTools ? "text" : "tools";
		}
	} catch (error) {
		problem = error.message;
	}
	return { reply, agent, problem };
}

/** The result in one sentence. */
export function describeTest({ reply, agent, problem }) {
	const answer = `✓ Connected, the model answered "${reply.slice(0, 30)}".`;
	if (agent === "tools") return `${answer} The agent can use its tools.`;
	if (agent === "text") {
		return `${answer} It has no tool calling, so the agent works with it through text. A bigger model makes fewer mistakes.`;
	}
	return problem
		? `${answer} But the agent cannot work with it: ${problem}`
		: `${answer} But it did not use a tool when asked, so the agent may not get far with it. Pick another model for agent work.`;
}

async function limited(task) {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), LIMIT);
	try {
		return await task(controller.signal);
	} catch (error) {
		if (!controller.signal.aborted) throw error;
		throw silent(aiConfig.activeProvider(), aiConfig.activeModel());
	} finally {
		clearTimeout(timer);
	}
}
