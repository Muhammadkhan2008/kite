/**
 * How much of a conversation is sent, from most to least: how many steps stay
 * whole, how many messages stay at all, and how long their texts may be, also
 * that of a skill, whose instructions are for the whole task.
 */
const LEVELS = [
	{ whole: 2, last: Number.POSITIVE_INFINITY, text: 400, skill: 3000 },
	{ whole: 1, last: 6, text: 400, wholeText: 6000 },
	{ whole: 1, last: 2, text: 400, wholeText: 1500, request: 3000 },
];
export const MOST_SHORT = LEVELS.length;

/**
 * A shorter copy of a conversation for a model with little room. What the
 * user asked first and last always stays, and every result keeps its call.
 * @param {import("agent/adapters").AgentMessage[]} messages
 * @param {number} level 0 (nothing left out) to MOST_SHORT
 */
export default function shorten(messages, level) {
	if (!level) return messages;
	const { whole, last, text, skill, wholeText, request } = LEVELS[level - 1];
	const asked = messages.flatMap(({ role, auto }, index) =>
		role === "user" && !auto ? [index] : [],
	);
	let start = Math.max(0, messages.length - last);
	while (messages[start]?.role === "tool") start--;
	const kept = messages.filter(
		(_, index) =>
			index >= start || index === asked[0] || index === asked.at(-1),
	);
	const steps = kept.filter(({ role }) => role === "assistant").length;
	let step = 0;
	const out = kept.map((message) => {
		if (message.role === "assistant") step++;
		if (message.role === "user") {
			return { ...message, content: cut(message.content, request) };
		}
		return cutMessage(message, step > steps - whole ? wholeText : text, skill);
	});
	const missing = messages.length - kept.length;
	if (missing) {
		const first = out.findIndex(({ role }) => role === "user");
		out[first].content +=
			`\n\n[Kite: ${missing} older messages were left out here so the conversation fits this model.]`;
	}
	return out;
}

function cutMessage(message, most, skill) {
	if (message.role === "tool") {
		const results = message.results.map(({ name, content, ...result }) => ({
			...result,
			name,
			content: cut(content, (name === "use_skill" && skill) || most),
		}));
		return { ...message, results };
	}
	const toolCalls = message.toolCalls?.map((call) => ({
		...call,
		args: Object.fromEntries(
			Object.entries(call.args).map(([name, value]) => [
				name,
				typeof value === "string" ? cut(value, most) : value,
			]),
		),
	}));
	return {
		...message,
		content: cut(message.content, most),
		...(toolCalls && { toolCalls }),
	};
}

function cut(text, most) {
	if (!most || !text || text.length <= most) return text;
	const head = Math.floor(most * 0.7);
	return `${text.slice(0, head)}\n… [${text.length - most} characters are left out here to save room] …\n${text.slice(head - most)}`;
}
